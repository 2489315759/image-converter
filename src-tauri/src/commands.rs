use std::path::{Path, PathBuf};

use crate::engine::format;
use crate::models::{ConversionConfig, TaskError};
use crate::scheduler::{self, BatchInput};

/// 递归扫描目录下的图片文件，供"导入文件夹"使用。
/// 前端 drag-drop 不会自动展开文件夹，故由 Rust 侧递归收集。
const IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif", "heic"];

#[tauri::command]
pub fn scan_images(dir: PathBuf) -> Result<Vec<PathBuf>, String> {
    fn walk(dir: &Path, out: &mut Vec<PathBuf>) -> std::io::Result<()> {
        for entry in std::fs::read_dir(dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.is_dir() {
                walk(&path, out)?;
            } else if let Some(ext) = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_lowercase())
            {
                if IMAGE_EXTS.contains(&ext.as_str()) {
                    out.push(path);
                }
            }
        }
        Ok(())
    }
    let mut out = Vec::new();
    walk(&dir, &mut out).map_err(|e| e.to_string())?;
    out.sort();
    Ok(out)
}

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

/// 批量转换命令。
/// - tasks：前端生成 id 的任务输入，保证进度事件可回填到正确列表项
/// - max_concurrency：可选并发上限，缺省=num_cpus，硬钳制在 [1, num_cpus*2]
///
/// 进度通过 "task://progress" 事件推送（每项 Processing + 最终状态）。
/// 重试：前端对失败项重调本命令（复用同一 id），不单独设 retry_task 命令，
/// 避免在 Rust 侧维护跨命令的 BatchJob 状态。
#[tauri::command]
pub async fn convert_batch(
    app: tauri::AppHandle,
    tasks: Vec<BatchInput>,
    config: ConversionConfig,
    max_concurrency: Option<usize>,
) -> Result<(), String> {
    let conc = max_concurrency
        .unwrap_or_else(num_cpus::get)
        .clamp(1, num_cpus::get() * 2);

    tokio::task::spawn_blocking(move || {
        scheduler::run_batch(app, tasks, config, conc);
    })
    .await
    .map_err(|e| format!("批量任务线程异常: {}", e))?;

    Ok(())
}

fn task_error_to_string(e: TaskError) -> String {
    serde_json::to_string(&e).unwrap_or_else(|_| e.to_string_simple())
}
