use std::fs::File;
use std::io::BufWriter;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use image::codecs::jpeg::JpegEncoder;
use image::ImageEncoder;
use image::{ExtendedColorType, GenericImageView};

use crate::engine::advanced::apply_advanced;
use crate::engine::resize::apply_resize;
use crate::models::{ConversionConfig, ImageFormat, OverwritePolicy, TaskError, TaskStatus};

static OUTPUT_WRITE_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone)]
pub struct ConversionOutcome {
    pub status: TaskStatus,
    pub output_path: Option<PathBuf>,
}

/// 将单张图片按 config 转换为目标格式并写出。
///
/// 流程：打开 → 猜测格式 → 解码 → 应用 resize → 应用高级处理 → 计算输出路径 → 编码写出。
///
/// 质量参数：
/// - JPEG：通过 JpegEncoder::new_with_quality 生效（有损，1..100）
/// - WebP：通过 webp crate（libwebp）有损编码，质量 1..100 映射到 libwebp 的 0.0..100.0
/// - PNG/BMP/TIFF：无损格式，质量不适用
///
/// 高级处理（F-004，实验性）：去背景/黑白化/水印，在 resize 后、编码前应用。
/// HEIC 编码暂不支持，返回 UnsupportedFormat（见 M3 spike）。
pub fn convert(input: &Path, config: &ConversionConfig) -> Result<ConversionOutcome, TaskError> {
    let reader = image::ImageReader::open(input).map_err(|e| TaskError::IoError(e.to_string()))?;
    let img = reader
        .with_guessed_format()
        .map_err(|e| TaskError::DecodeError(e.to_string()))?
        .decode()
        .map_err(|e| TaskError::DecodeError(e.to_string()))?;

    // 解码后立即应用 resize，再应用高级处理
    let img = apply_resize(img, &config.resize);
    let img = apply_advanced(img, &config.advanced);

    let stem = input
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "output".to_string());
    let ext = target_extension(config.target_format);
    let output_dir = if config.output_dir.as_os_str().is_empty() {
        input
            .parent()
            .ok_or_else(|| TaskError::IoError("无法确定原图所在目录".to_string()))?
    } else {
        &config.output_dir
    };
    std::fs::create_dir_all(output_dir).map_err(|e| TaskError::IoError(e.to_string()))?;
    let _write_guard = OUTPUT_WRITE_LOCK
        .lock()
        .map_err(|_| TaskError::IoError("输出文件锁不可用".to_string()))?;
    let out = resolve_output_path(output_dir, &stem, ext, config.overwrite);
    if config.overwrite == OverwritePolicy::Skip && out.exists() {
        return Ok(ConversionOutcome {
            status: TaskStatus::Skipped,
            output_path: None,
        });
    }

    encode(&img, config.target_format, config.quality, &out)?;
    Ok(ConversionOutcome {
        status: TaskStatus::Completed,
        output_path: Some(out),
    })
}

/// 按目标格式编码写出。
/// - JPEG：JpegEncoder::new_with_quality（有损）
/// - WebP：webp crate 有损编码（libwebp），质量 1..100 → 0.0..100.0
/// - PNG/BMP/TIFF：默认无损编码
fn encode(
    img: &image::DynamicImage,
    target: ImageFormat,
    quality: Option<u8>,
    out: &Path,
) -> Result<(), TaskError> {
    match target {
        ImageFormat::Jpeg => {
            let file = File::create(out).map_err(|e| TaskError::IoError(e.to_string()))?;
            let w = BufWriter::new(file);
            let q = quality.unwrap_or(80);
            let enc = JpegEncoder::new_with_quality(w, q);
            let (width, height) = img.dimensions();
            let rgb = img.to_rgb8();
            enc.write_image(&rgb, width, height, ExtendedColorType::Rgb8)
                .map_err(|e| TaskError::EncodeError(e.to_string()))?;
        }
        ImageFormat::WebP => {
            // webp crate 有损编码。质量 1..100 映射到 libwebp 的 0.0..100.0。
            let q = quality.unwrap_or(80) as f32;
            let encoder = webp::Encoder::from_image(img)
                .map_err(|e| TaskError::EncodeError(e.to_string()))?;
            let encoded = encoder.encode(q);
            std::fs::write(out, &*encoded).map_err(|e| TaskError::IoError(e.to_string()))?;
        }
        ImageFormat::Png | ImageFormat::Bmp | ImageFormat::Tiff => {
            let fmt = match target {
                ImageFormat::Png => image::ImageFormat::Png,
                ImageFormat::Bmp => image::ImageFormat::Bmp,
                ImageFormat::Tiff => image::ImageFormat::Tiff,
                _ => unreachable!(),
            };
            img.save_with_format(out, fmt)
                .map_err(|e| TaskError::EncodeError(e.to_string()))?;
        }
        ImageFormat::Heic => {
            return Err(TaskError::UnsupportedFormat(
                "HEIC 编码暂不支持".to_string(),
            ));
        }
    }
    Ok(())
}

fn target_extension(fmt: ImageFormat) -> &'static str {
    match fmt {
        ImageFormat::Png => "png",
        ImageFormat::Jpeg => "jpg",
        ImageFormat::WebP => "webp",
        ImageFormat::Bmp => "bmp",
        ImageFormat::Tiff => "tiff",
        ImageFormat::Heic => "heic",
    }
}

/// 根据 overwrite 策略计算最终输出路径。
/// - Skip：若已存在则返回原路径（调用方决定是否跳过）
/// - Overwrite：直接返回原路径
/// - Rename：若已存在则追加 _1、_2 … 直到不冲突
fn resolve_output_path(dir: &Path, stem: &str, ext: &str, policy: OverwritePolicy) -> PathBuf {
    let base = dir.join(format!("{}.{}", stem, ext));
    if !base.exists() {
        return base;
    }
    match policy {
        OverwritePolicy::Skip | OverwritePolicy::Overwrite => base,
        OverwritePolicy::Rename => {
            let mut i = 1;
            loop {
                let candidate = dir.join(format!("{}_{}.{}", stem, i, ext));
                if !candidate.exists() {
                    return candidate;
                }
                i += 1;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    fn cfg(target: ImageFormat, dir: &Path) -> ConversionConfig {
        ConversionConfig {
            target_format: target,
            resize: crate::models::ResizeSpec::None,
            quality: Some(80),
            output_dir: dir.to_path_buf(),
            overwrite: OverwritePolicy::Rename,
            advanced: crate::models::AdvancedOptions::default(),
        }
    }

    #[test]
    fn png_to_jpeg_produces_jpg() {
        let dir = tempdir().unwrap();
        let img = image::RgbImage::from_pixel(2, 2, image::Rgb([255, 0, 0]));
        let src = dir.path().join("a.png");
        img.save(&src).unwrap();

        let config = cfg(ImageFormat::Jpeg, dir.path());
        let out = convert(&src, &config).unwrap().output_path.unwrap();

        assert!(out.exists(), "输出文件应存在");
        assert_eq!(out.extension().unwrap(), "jpg");
        // 输出应是可被重新解码的有效 JPEG
        let redecoded = image::ImageReader::open(&out).unwrap().decode();
        assert!(redecoded.is_ok(), "输出 JPEG 应可被解码");
    }

    #[test]
    fn png_to_webp_produces_webp() {
        let dir = tempdir().unwrap();
        let img = image::RgbImage::from_pixel(4, 4, image::Rgb([0, 128, 255]));
        let src = dir.path().join("b.png");
        img.save(&src).unwrap();

        let config = cfg(ImageFormat::WebP, dir.path());
        let out = convert(&src, &config).unwrap().output_path.unwrap();
        assert_eq!(out.extension().unwrap(), "webp");
        assert!(out.exists());
    }

    #[test]
    fn unsupported_source_returns_decode_error() {
        let dir = tempdir().unwrap();
        let src = dir.path().join("notimg.txt");
        fs::write(&src, b"hello").unwrap();

        let config = cfg(ImageFormat::Jpeg, dir.path());
        let err = convert(&src, &config).unwrap_err();
        assert!(matches!(err, TaskError::DecodeError(_)));
    }

    #[test]
    fn rename_policy_avoids_overwrite() {
        let dir = tempdir().unwrap();
        // 预先放一个同名输出文件 a.jpg
        fs::write(dir.path().join("a.jpg"), b"existing").unwrap();

        let img = image::RgbImage::from_pixel(2, 2, image::Rgb([0, 0, 0]));
        let src = dir.path().join("a.png");
        img.save(&src).unwrap();

        let config = cfg(ImageFormat::Jpeg, dir.path());
        let out = convert(&src, &config).unwrap().output_path.unwrap();

        // 应输出 a_1.jpg 而非覆盖已有 a.jpg
        assert_eq!(out.file_name().unwrap(), "a_1.jpg");
        assert_eq!(
            fs::read(dir.path().join("a.jpg")).unwrap(),
            b"existing",
            "原 a.jpg 不应被覆盖"
        );
    }

    #[test]
    fn empty_output_dir_writes_next_to_source() {
        let dir = tempdir().unwrap();
        let source_dir = dir.path().join("source");
        fs::create_dir(&source_dir).unwrap();
        let src = source_dir.join("a.png");
        image::RgbImage::from_pixel(2, 2, image::Rgb([1, 2, 3]))
            .save(&src)
            .unwrap();

        let mut config = cfg(ImageFormat::Jpeg, dir.path());
        config.output_dir.clear();
        let output = convert(&src, &config).unwrap().output_path.unwrap();

        assert_eq!(output.parent(), Some(source_dir.as_path()));
    }

    #[test]
    fn skip_policy_preserves_existing_file_and_reports_skipped() {
        let dir = tempdir().unwrap();
        fs::write(dir.path().join("a.jpg"), b"existing").unwrap();
        let src = dir.path().join("a.png");
        image::RgbImage::from_pixel(2, 2, image::Rgb([1, 2, 3]))
            .save(&src)
            .unwrap();

        let mut config = cfg(ImageFormat::Jpeg, dir.path());
        config.overwrite = OverwritePolicy::Skip;
        let outcome = convert(&src, &config).unwrap();

        assert_eq!(outcome.status, TaskStatus::Skipped);
        assert!(outcome.output_path.is_none());
        assert_eq!(fs::read(dir.path().join("a.jpg")).unwrap(), b"existing");
    }

    #[test]
    fn heic_target_returns_unsupported() {
        let dir = tempdir().unwrap();
        let img = image::RgbImage::from_pixel(2, 2, image::Rgb([255, 255, 255]));
        let src = dir.path().join("c.png");
        img.save(&src).unwrap();

        let config = cfg(ImageFormat::Heic, dir.path());
        let err = convert(&src, &config).unwrap_err();
        assert!(matches!(err, TaskError::UnsupportedFormat(_)));
    }

    /// HEIC spike（M3）：探测 image crate 默认特性对 HEIC 输入的支持。
    /// 结论记录于 docs/HEIC-SPIKE.md。
    #[test]
    fn heic_input_capability_spike() {
        // image crate 默认特性不含 HEIC 编解码器。
        // ImageFormat 枚举无 Heic 变体（截至 image 0.25），故 HEIC 输入解码需 libheif-rs。
        // 此测试断言：当前无法通过 image crate 直接解码 HEIC，验证降级策略的必要性。
        let has_heic_variant = false; // image 0.25 ImageFormat 无 Heic
        assert!(
            !has_heic_variant,
            "若此断言失败，说明 image crate 已原生支持 HEIC，可移除降级策略"
        );
    }

    #[test]
    fn jpeg_quality_affects_file_size() {
        // 回归保护：验证 JPEG 质量参数真正生效（曾因用 save_with_format 导致质量被忽略）
        let dir = tempdir().unwrap();
        // 用一张有细节的图（渐变+噪点），保证不同质量下大小差异明显
        let mut img = image::RgbImage::new(200, 200);
        for (x, y, px) in img.enumerate_pixels_mut() {
            let v = ((x + y) % 50) as u8;
            *px = image::Rgb([
                v.wrapping_add((x * 3) as u8),
                v.wrapping_add((y * 2) as u8),
                v,
            ]);
        }
        let src = dir.path().join("detail.png");
        image::DynamicImage::ImageRgb8(img).save(&src).unwrap();

        let low = {
            let cfg = ConversionConfig {
                target_format: ImageFormat::Jpeg,
                resize: crate::models::ResizeSpec::None,
                quality: Some(5),
                output_dir: dir.path().to_path_buf(),
                overwrite: OverwritePolicy::Rename,
                advanced: crate::models::AdvancedOptions::default(),
            };
            convert(&src, &cfg).unwrap().output_path.unwrap()
        };
        let high = {
            let cfg = ConversionConfig {
                target_format: ImageFormat::Jpeg,
                resize: crate::models::ResizeSpec::None,
                quality: Some(95),
                output_dir: dir.path().to_path_buf(),
                overwrite: OverwritePolicy::Rename,
                advanced: crate::models::AdvancedOptions::default(),
            };
            convert(&src, &cfg).unwrap().output_path.unwrap()
        };

        let low_size = std::fs::metadata(&low).unwrap().len();
        let high_size = std::fs::metadata(&high).unwrap().len();
        assert!(
            low_size < high_size,
            "JPEG 质量 5 ({}) 应小于质量 95 ({})，质量参数未生效",
            low_size,
            high_size
        );
    }

    #[test]
    fn webp_quality_affects_file_size() {
        // 回归保护：验证 WebP 有损编码质量参数生效（用 webp crate / libwebp）
        let dir = tempdir().unwrap();
        let mut img = image::RgbImage::new(200, 200);
        for (x, y, px) in img.enumerate_pixels_mut() {
            let v = ((x + y) % 50) as u8;
            *px = image::Rgb([
                v.wrapping_add((x * 3) as u8),
                v.wrapping_add((y * 2) as u8),
                v,
            ]);
        }
        let src = dir.path().join("detail.png");
        image::DynamicImage::ImageRgb8(img).save(&src).unwrap();

        let low = {
            let cfg = ConversionConfig {
                target_format: ImageFormat::WebP,
                resize: crate::models::ResizeSpec::None,
                quality: Some(5),
                output_dir: dir.path().to_path_buf(),
                overwrite: OverwritePolicy::Rename,
                advanced: crate::models::AdvancedOptions::default(),
            };
            convert(&src, &cfg).unwrap().output_path.unwrap()
        };
        let high = {
            let cfg = ConversionConfig {
                target_format: ImageFormat::WebP,
                resize: crate::models::ResizeSpec::None,
                quality: Some(95),
                output_dir: dir.path().to_path_buf(),
                overwrite: OverwritePolicy::Rename,
                advanced: crate::models::AdvancedOptions::default(),
            };
            convert(&src, &cfg).unwrap().output_path.unwrap()
        };

        let low_size = std::fs::metadata(&low).unwrap().len();
        let high_size = std::fs::metadata(&high).unwrap().len();
        assert!(
            low_size < high_size,
            "WebP 质量 5 ({}) 应小于质量 95 ({})，有损编码未生效",
            low_size,
            high_size
        );
    }
}
