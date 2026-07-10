use image::DynamicImage;

use crate::models::AdvancedOptions;

/// 应用高级处理（F-004，实验性）。顺序：去背景 → 黑白化 → 水印。
/// 任一未启用则跳过。基础质量，明确标注实验性（见 HEIC-SPIKE 类似策略）。
pub fn apply_advanced(img: DynamicImage, opts: &AdvancedOptions) -> DynamicImage {
    let img = if opts.remove_background {
        remove_background(img)
    } else {
        img
    };
    let img = if opts.grayscale { grayscale(img) } else { img };
    let img = if let Some(text) = opts.watermark.as_ref().filter(|s| !s.is_empty()) {
        add_watermark(img, text)
    } else {
        img
    };
    img
}

/// 黑白化：转为灰度再转回 RGB（保持可编码为 JPEG/WebP）。
pub fn grayscale(img: DynamicImage) -> DynamicImage {
    let luma = img.to_luma8();
    DynamicImage::ImageRgb8(image::DynamicImage::ImageLuma8(luma).to_rgb8())
}

/// 加文字水印：右下角半透明白色条（无字体依赖的简化实现）。
/// 完整文字水印需嵌入字体文件，首版用矩形条占位以避免外部字体依赖。
pub fn add_watermark(img: DynamicImage, text: &str) -> DynamicImage {
    let mut rgba = img.to_rgba8();
    let (w, h) = rgba.dimensions();
    let bar_h = (h / 20).max(8);
    let bar_w = (w / 3).min((text.len() as u32).saturating_mul(bar_h / 2).max(1));
    let x = w.saturating_sub(bar_w + 8);
    let y = h.saturating_sub(bar_h + 8);
    for py in y..y + bar_h {
        for px in x..x + bar_w {
            if px < w && py < h {
                let p = rgba.get_pixel_mut(px, py);
                p.0[0] = p.0[0].saturating_add((255 - p.0[0]) / 2);
                p.0[1] = p.0[1].saturating_add((255 - p.0[1]) / 2);
                p.0[2] = p.0[2].saturating_add((255 - p.0[2]) / 2);
                p.0[3] = 255;
            }
        }
    }
    DynamicImage::ImageRgba8(rgba)
}

/// 去背景（基础阈值法，实验性）：
/// 假设主体居中、边缘为背景。取四角颜色均值为背景色，将与背景色差异小于阈值的像素置透明。
/// 仅对 RGBA 输出有效；对不透明格式（JPEG）会丢失透明度。质量有限，标注实验性。
pub fn remove_background(img: DynamicImage) -> DynamicImage {
    let mut rgba = img.to_rgba8();
    let (w, h) = rgba.dimensions();
    if w == 0 || h == 0 {
        return DynamicImage::ImageRgba8(rgba);
    }
    // 四角采样作为背景色估计
    let corners = [
        rgba.get_pixel(0, 0),
        rgba.get_pixel(w - 1, 0),
        rgba.get_pixel(0, h - 1),
        rgba.get_pixel(w - 1, h - 1),
    ];
    let bg = corners.iter().fold([0u32; 4], |acc, p| {
        [
            acc[0] + p.0[0] as u32,
            acc[1] + p.0[1] as u32,
            acc[2] + p.0[2] as u32,
            acc[3] + p.0[3] as u32,
        ]
    });
    let bg = [bg[0] / 4, bg[1] / 4, bg[2] / 4];

    let threshold: u32 = 40; // 颜色差异阈值
    for py in 0..h {
        for px in 0..w {
            let p = rgba.get_pixel(px, py);
            let diff = (p.0[0] as i32 - bg[0] as i32).unsigned_abs()
                + (p.0[1] as i32 - bg[1] as i32).unsigned_abs()
                + (p.0[2] as i32 - bg[2] as i32).unsigned_abs();
            if diff < threshold {
                rgba.get_pixel_mut(px, py).0 = [0, 0, 0, 0];
            }
        }
    }
    DynamicImage::ImageRgba8(rgba)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{GenericImageView, RgbImage};

    fn red(w: u32, h: u32) -> DynamicImage {
        DynamicImage::ImageRgb8(RgbImage::from_pixel(w, h, image::Rgb([255, 0, 0])))
    }

    #[test]
    fn grayscale_produces_gray_pixels() {
        // 红色转灰度后，R=G=B（灰度）
        let out = grayscale(red(4, 4));
        let rgb = out.to_rgb8();
        let p = rgb.get_pixel(0, 0);
        assert_eq!(p.0[0], p.0[1]);
        assert_eq!(p.0[1], p.0[2]);
    }

    #[test]
    fn grayscale_red_becomes_midgray() {
        // 红色 (255,0,0) 经 ITU-R BT.709: 0.2126*255 ≈ 54
        let out = grayscale(red(2, 2));
        let rgb = out.to_rgb8();
        let p = rgb.get_pixel(0, 0);
        assert_eq!(p.0[0], 54);
    }

    #[test]
    fn watermark_modifies_pixels() {
        let img = red(100, 100);
        let before = img.to_rgba8().get_pixel(90, 88).0;
        let out = add_watermark(img, "©");
        let rgba = out.to_rgba8();
        // 水印区在右下角 (88..92, 84..92)，取中心 (90, 88) 验证
        let after = rgba.get_pixel(90, 88).0;
        assert_ne!(before, after, "水印区域像素应被修改");
    }

    #[test]
    fn remove_background_clears_corner_colored_region() {
        // 4x4 全红图，四角红色 → 背景红 → 全部被判定为背景置透明
        let out = remove_background(red(4, 4));
        let rgba = out.to_rgba8();
        let p = rgba.get_pixel(0, 0);
        assert_eq!(p.0[3], 0, "角像素应被置透明");
    }

    #[test]
    fn remove_background_keeps_distinct_subject() {
        // 中心绿点、四周红色背景；绿色与红色差异大，应保留不透明
        let mut img = RgbImage::new(5, 5);
        for (_, _, p) in img.enumerate_pixels_mut() {
            *p = image::Rgb([255, 0, 0]); // 红背景
        }
        img.put_pixel(2, 2, image::Rgb([0, 255, 0])); // 绿色主体
        let out = remove_background(DynamicImage::ImageRgb8(img));
        let rgba = out.to_rgba8();
        let center = rgba.get_pixel(2, 2);
        assert_eq!(center.0[3], 255, "中心绿点应保留不透明");
    }

    #[test]
    fn apply_advanced_chains_all_options() {
        let opts = AdvancedOptions {
            grayscale: true,
            watermark: Some("©".to_string()),
            remove_background: true,
        };
        // 不 panic 即可（全红图去背景后全透明，再灰度+水印）
        let out = apply_advanced(red(10, 10), &opts);
        assert_eq!(out.dimensions(), (10, 10));
    }

    #[test]
    fn apply_advanced_noop_when_all_disabled() {
        let opts = AdvancedOptions::default();
        let img = red(4, 4);
        let out = apply_advanced(img, &opts);
        // 无操作应保持原像素
        let rgb = out.to_rgb8();
        let p = rgb.get_pixel(0, 0);
        assert_eq!(p.0, [255, 0, 0]);
    }
}
