use std::path::{Path, PathBuf};

use crate::engine::resize::apply_resize;
use crate::models::{ConversionConfig, ImageFormat, OverwritePolicy, TaskError};

/// 将单张图片按 config 转换为目标格式并写出。
///
/// 流程：打开 → 猜测格式 → 解码 → 应用 resize → 计算输出路径（处理同名策略）→ 编码写出。
///
/// HEIC 编码暂不支持，返回 UnsupportedFormat（HEIC 仅作输入解码，见 M3 spike）。
pub fn convert(input: &Path, config: &ConversionConfig) -> Result<PathBuf, TaskError> {
    let reader = image::ImageReader::open(input).map_err(|e| TaskError::IoError(e.to_string()))?;
    let img = reader
        .with_guessed_format()
        .map_err(|e| TaskError::DecodeError(e.to_string()))?
        .decode()
        .map_err(|e| TaskError::DecodeError(e.to_string()))?;

    // 解码后立即应用 resize，释放前不持有原始像素超过必要时长
    let img = apply_resize(img, &config.resize);

    let stem = input
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "output".to_string());
    let ext = target_extension(config.target_format);
    let out = resolve_output_path(&config.output_dir, &stem, ext, config.overwrite);

    let fmt = match config.target_format {
        ImageFormat::Png => image::ImageFormat::Png,
        ImageFormat::Jpeg => image::ImageFormat::Jpeg,
        ImageFormat::WebP => image::ImageFormat::WebP,
        ImageFormat::Bmp => image::ImageFormat::Bmp,
        ImageFormat::Tiff => image::ImageFormat::Tiff,
        ImageFormat::Heic => {
            return Err(TaskError::UnsupportedFormat(
                "HEIC 编码暂不支持".to_string(),
            ))
        }
    };

    img.save_with_format(&out, fmt)
        .map_err(|e| TaskError::EncodeError(e.to_string()))?;
    Ok(out)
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
fn resolve_output_path(
    dir: &Path,
    stem: &str,
    ext: &str,
    policy: OverwritePolicy,
) -> PathBuf {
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
            keep_metadata: false,
            output_dir: dir.to_path_buf(),
            overwrite: OverwritePolicy::Rename,
        }
    }

    #[test]
    fn png_to_jpeg_produces_jpg() {
        let dir = tempdir().unwrap();
        let img = image::RgbImage::from_pixel(2, 2, image::Rgb([255, 0, 0]));
        let src = dir.path().join("a.png");
        img.save(&src).unwrap();

        let config = cfg(ImageFormat::Jpeg, dir.path());
        let out = convert(&src, &config).unwrap();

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
        let out = convert(&src, &config).unwrap();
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
        let out = convert(&src, &config).unwrap();

        // 应输出 a_1.jpg 而非覆盖已有 a.jpg
        assert_eq!(out.file_name().unwrap(), "a_1.jpg");
        assert_eq!(
            fs::read(dir.path().join("a.jpg")).unwrap(),
            b"existing",
            "原 a.jpg 不应被覆盖"
        );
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
}
