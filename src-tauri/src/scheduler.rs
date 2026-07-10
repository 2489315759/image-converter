use std::panic::AssertUnwindSafe;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

use crate::engine::format;
use crate::models::{ConversionConfig, TaskError, TaskStatus};

/// 前端传入的单个批量任务输入（id 由前端生成，保证事件可回填到正确列表项）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BatchInput {
    pub id: Uuid,
    pub source_path: PathBuf,
}

/// 任务进度事件，通过 "task://progress" 事件推送给前端。
#[derive(Debug, Clone, Serialize)]
pub struct TaskProgress {
    pub id: Uuid,
    pub status: TaskStatus,
    pub output_path: Option<PathBuf>,
    pub size_before: u64,
    pub size_after: Option<u64>,
    pub error: Option<TaskError>,
}

/// 处理单个任务（不依赖 AppHandle，便于单测）。
/// 容错继续核心：单项失败返回 Failed，不 panic；调用方据此继续其余项。
pub fn process_one(task: &BatchInput, config: &ConversionConfig) -> TaskProgress {
    let id = task.id;
    let size_before = std::fs::metadata(&task.source_path)
        .map(|m| m.len())
        .unwrap_or(0);

    // catch_unwind 隔离：即使 image crate 对畸形图片 panic，也不崩溃进程
    let result = std::panic::catch_unwind(AssertUnwindSafe(|| {
        format::convert(&task.source_path, config)
    }));

    match result {
        Ok(Ok(outcome)) => {
            let size_after = outcome
                .output_path
                .as_ref()
                .and_then(|out| std::fs::metadata(out).map(|m| m.len()).ok());
            TaskProgress {
                id,
                status: outcome.status,
                output_path: outcome.output_path,
                size_before,
                size_after,
                error: None,
            }
        }
        Ok(Err(e)) => TaskProgress {
            id,
            status: TaskStatus::Failed,
            output_path: None,
            size_before,
            size_after: None,
            error: Some(e),
        },
        Err(_) => TaskProgress {
            id,
            status: TaskStatus::Failed,
            output_path: None,
            size_before,
            size_after: None,
            error: Some(TaskError::DecodeError("任务线程异常终止".to_string())),
        },
    }
}

/// 运行整批任务。用独立 rayon 线程池限制并发（硬上限由调用方钳制）。
/// 每项先发 Processing 事件，处理完发最终状态事件。单项失败不中断其余项。
pub fn run_batch(
    app: AppHandle,
    tasks: Vec<BatchInput>,
    config: ConversionConfig,
    max_concurrency: usize,
    cancelled: Arc<AtomicBool>,
) {
    let threads = max_concurrency.clamp(1, num_cpus::get() * 2);
    let pool = rayon::ThreadPoolBuilder::new()
        .num_threads(threads)
        .build()
        .expect("failed to create rayon thread pool");

    pool.install(move || {
        tasks.par_iter().for_each(|task| {
            if cancelled.load(Ordering::Acquire) {
                let _ = app.emit(
                    "task://progress",
                    TaskProgress {
                        id: task.id,
                        status: TaskStatus::Cancelled,
                        output_path: None,
                        size_before: 0,
                        size_after: None,
                        error: None,
                    },
                );
                return;
            }
            // 发送 Processing 事件（UI 逐项状态可见）
            let _ = app.emit(
                "task://progress",
                TaskProgress {
                    id: task.id,
                    status: TaskStatus::Processing,
                    output_path: None,
                    size_before: 0,
                    size_after: None,
                    error: None,
                },
            );
            let progress = process_one(task, &config);
            let _ = app.emit("task://progress", progress);
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{ImageFormat, OverwritePolicy, ResizeSpec};
    use tempfile::tempdir;

    fn cfg(target: ImageFormat, dir: &std::path::Path) -> ConversionConfig {
        ConversionConfig {
            target_format: target,
            resize: ResizeSpec::None,
            quality: Some(80),
            output_dir: dir.to_path_buf(),
            overwrite: OverwritePolicy::Rename,
            advanced: crate::models::AdvancedOptions::default(),
        }
    }

    #[test]
    fn process_one_success_returns_completed() {
        let dir = tempdir().unwrap();
        let img = image::RgbImage::from_pixel(2, 2, image::Rgb([0, 255, 0]));
        let src = dir.path().join("ok.png");
        img.save(&src).unwrap();

        let task = BatchInput {
            id: Uuid::new_v4(),
            source_path: src,
        };
        let progress = process_one(&task, &cfg(ImageFormat::Jpeg, dir.path()));
        assert_eq!(progress.status, TaskStatus::Completed);
        assert!(progress.output_path.is_some());
        assert!(progress.size_after.is_some());
        assert!(progress.error.is_none());
    }

    #[test]
    fn process_one_missing_file_returns_failed_not_panic() {
        let dir = tempdir().unwrap();
        let task = BatchInput {
            id: Uuid::new_v4(),
            source_path: dir.path().join("nonexistent.png"),
        };
        let progress = process_one(&task, &cfg(ImageFormat::Jpeg, dir.path()));
        assert_eq!(progress.status, TaskStatus::Failed);
        assert!(progress.error.is_some());
    }

    #[test]
    fn process_one_corrupt_file_returns_failed_not_panic() {
        let dir = tempdir().unwrap();
        let src = dir.path().join("corrupt.png");
        std::fs::write(&src, b"not really a png").unwrap();

        let task = BatchInput {
            id: Uuid::new_v4(),
            source_path: src,
        };
        let progress = process_one(&task, &cfg(ImageFormat::Jpeg, dir.path()));
        assert_eq!(progress.status, TaskStatus::Failed);
        // 关键：进程未崩溃，能返回 Failed
        assert!(matches!(progress.error, Some(TaskError::DecodeError(_))));
    }
}
