use crate::models::ResizeSpec;
use image::{imageops::FilterType, DynamicImage};

/// 按缩放规格调整图片尺寸。在解码后、编码前于内存中完成。
///
/// - None：原样返回
/// - Fit{w,h}：保持比例缩放，使宽高都不超过 w/h（image::DynamicImage::resize）
/// - Exact{w,h}：强制精确尺寸，不保持比例（resize_exact）
/// - Scale{percent}：按百分比等比缩放
pub fn apply_resize(img: DynamicImage, spec: &ResizeSpec) -> DynamicImage {
    const FILTER: FilterType = FilterType::Lanczos3;
    match spec {
        ResizeSpec::None => img,
        ResizeSpec::Fit { w, h } => img.resize(*w, *h, FILTER),
        ResizeSpec::Exact { w, h } => img.resize_exact(*w, *h, FILTER),
        ResizeSpec::Scale { percent } => {
            let p = (*percent as f32) / 100.0;
            let new_w = ((img.width() as f32) * p).round().max(1.0) as u32;
            let new_h = ((img.height() as f32) * p).round().max(1.0) as u32;
            img.resize_exact(new_w, new_h, FILTER)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{GenericImageView, RgbImage};

    fn red(w: u32, h: u32) -> DynamicImage {
        DynamicImage::ImageRgb8(RgbImage::from_pixel(w, h, image::Rgb([255, 0, 0])))
    }

    #[test]
    fn none_keeps_dimensions() {
        let img = red(100, 100);
        let out = apply_resize(img, &ResizeSpec::None);
        assert_eq!(out.dimensions(), (100, 100));
    }

    #[test]
    fn fit_preserves_aspect_within_box() {
        // 100x50 图，Fit 到 40x40 → 保持比例应在 40x20
        let img = red(100, 50);
        let out = apply_resize(img, &ResizeSpec::Fit { w: 40, h: 40 });
        assert_eq!(out.dimensions(), (40, 20));
    }

    #[test]
    fn fit_square_stays_square() {
        let img = red(100, 100);
        let out = apply_resize(img, &ResizeSpec::Fit { w: 50, h: 50 });
        assert_eq!(out.dimensions(), (50, 50));
    }

    #[test]
    fn exact_forces_dimensions() {
        // 100x100 图强制 30x20（不保持比例）
        let img = red(100, 100);
        let out = apply_resize(img, &ResizeSpec::Exact { w: 30, h: 20 });
        assert_eq!(out.dimensions(), (30, 20));
    }

    #[test]
    fn scale_halves_dimensions() {
        let img = red(100, 60);
        let out = apply_resize(img, &ResizeSpec::Scale { percent: 50 });
        assert_eq!(out.dimensions(), (50, 30));
    }
}
