use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use uuid::Uuid;
use chrono::{DateTime, Utc};

/// 支持的图片格式。HEIC 为实验性（构建期检测能力，不可用时降级为 UnsupportedFormat）。
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum ImageFormat {
    Png,
    Jpeg,
    WebP,
    Bmp,
    Tiff,
    Heic,
}

/// 单个转换任务的状态机。
/// Pending → Processing → Completed | Failed | Skipped | Cancelled
/// Failed → Processing（重试，入队队尾）
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum TaskStatus {
    Pending,
    Processing,
    Completed,
    Failed,
    Skipped,
    Cancelled,
}

/// 任务错误分类，UI 转人话表达（见 ux-expert 分析 §6.2）。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", content = "message")]
pub enum TaskError {
    DecodeError(String),
    EncodeError(String),
    UnsupportedFormat(String),
    IoError(String),
    DiskFull,
    Cancelled,
}

/// 缩放规格。resize 在解码后、编码前于内存中完成。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type")]
pub enum ResizeSpec {
    None,
    Fit { w: u32, h: u32 },
    Exact { w: u32, h: u32 },
    Scale { percent: u8 },
}

/// 同名文件输出策略。默认 Rename（如 name_1.png）。
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum OverwritePolicy {
    Skip,
    Overwrite,
    Rename,
}

/// 高级处理选项（F-004，标注实验性）。任意组合，在格式转换前应用。
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct AdvancedOptions {
    /// 黑白化（灰度转换）
    pub grayscale: bool,
    /// 加文字水印（内容为空则不加水印）
    pub watermark: Option<String>,
    /// 去背景（基础阈值法，实验性，质量有限）
    pub remove_background: bool,
}

/// 转换配置，驱动格式编解码、resize 与高级处理分支。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ConversionConfig {
    pub target_format: ImageFormat,
    pub resize: ResizeSpec,
    /// 有损格式的质量参数，范围 1..100，由调用方校验。
    pub quality: Option<u8>,
    pub keep_metadata: bool,
    pub output_dir: PathBuf,
    pub overwrite: OverwritePolicy,
    /// 高级处理（F-004），可选
    #[serde(default)]
    pub advanced: AdvancedOptions,
}

/// 单个图片转换任务。状态可序列化，支持中断后恢复。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImageTask {
    pub id: Uuid,
    pub source_path: PathBuf,
    pub source_format: ImageFormat,
    pub target_format: ImageFormat,
    pub status: TaskStatus,
    pub progress: u8,
    pub error: Option<TaskError>,
    pub output_path: Option<PathBuf>,
    pub size_before: u64,
    pub size_after: Option<u64>,
    pub started_at: Option<DateTime<Utc>>,
    pub completed_at: Option<DateTime<Utc>>,
}

impl TaskError {
    /// 供 IPC 错误通道使用的简化字符串（非人话，人话由前端映射）。
    pub fn to_string_simple(&self) -> String {
        format!("{:?}", self)
    }
}
