use std::path::PathBuf;

use crate::engine::format;
use crate::models::{ConversionConfig, TaskError};

/// 单图转换命令。图像解码/编码是 CPU 密集型，用 spawn_blocking 避免阻塞 Tauri 异步运行时。
/// 错误以 serde 序列化的 TaskError 字符串返回，前端可反序列化或直接展示。
#[tauri::command]
pub async fn convert_one(
    source: PathBuf,
    config: ConversionConfig,
) -> Result<PathBuf, String> {
    tokio::task::spawn_blocking(move || format::convert(&source, &config))
        .await
        .map_err(|e| format!("任务线程异常: {}", e))?
        .map_err(task_error_to_string)
}

fn task_error_to_string(e: TaskError) -> String {
    serde_json::to_string(&e).unwrap_or_else(|_| e.to_string_simple())
}
