use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use tauri::Manager;
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;

use crate::engine::format;
use crate::models::{ConversionConfig, TaskError};
use crate::scheduler::{self, BatchInput};
use crate::settings::{self, AppSettings, Preset};

static SETTINGS_LOCK: Mutex<()> = Mutex::new(());

#[derive(Clone, Default)]
pub struct BatchControl(Arc<AtomicBool>);

/// 递归扫描目录下的图片文件，供"导入文件夹"使用。
/// 前端 drag-drop 不会自动展开文件夹，故由 Rust 侧递归收集。
const IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif"];

fn is_supported_image(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| IMAGE_EXTS.contains(&ext.to_lowercase().as_str()))
        .unwrap_or(false)
}

#[tauri::command]
pub fn scan_images(dir: PathBuf) -> Result<Vec<PathBuf>, String> {
    fn walk(dir: &Path, out: &mut Vec<PathBuf>) -> std::io::Result<()> {
        for entry in std::fs::read_dir(dir)? {
            let entry = entry?;
            let path = entry.path();
            if path.is_dir() {
                walk(&path, out)?;
            } else if is_supported_image(&path) {
                out.push(path);
            }
        }
        Ok(())
    }
    let mut out = Vec::new();
    if dir.is_dir() {
        walk(&dir, &mut out).map_err(|e| e.to_string())?;
    } else if dir.is_file() && is_supported_image(&dir) {
        out.push(dir);
    }
    out.sort();
    Ok(out)
}

/// 单图转换命令。图像解码/编码是 CPU 密集型，用 spawn_blocking 避免阻塞 Tauri 异步运行时。
/// 错误以 serde 序列化的 TaskError 字符串返回，前端可反序列化或直接展示。
#[tauri::command]
pub async fn convert_one(source: PathBuf, config: ConversionConfig) -> Result<PathBuf, String> {
    let source_for_convert = source.clone();
    tokio::task::spawn_blocking(move || format::convert(&source_for_convert, &config))
        .await
        .map_err(|e| format!("任务线程异常: {}", e))?
        .map(|outcome| outcome.output_path.unwrap_or(source))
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
    control: tauri::State<'_, BatchControl>,
    tasks: Vec<BatchInput>,
    config: ConversionConfig,
    max_concurrency: Option<usize>,
) -> Result<(), String> {
    let conc = max_concurrency
        .unwrap_or_else(num_cpus::get)
        .clamp(1, num_cpus::get() * 2);

    control.0.store(false, Ordering::Release);
    let cancelled = control.0.clone();
    tokio::task::spawn_blocking(move || {
        scheduler::run_batch(app, tasks, config, conc, cancelled);
    })
    .await
    .map_err(|e| format!("批量任务线程异常: {}", e))?;

    Ok(())
}

#[tauri::command]
pub fn cancel_batch(control: tauri::State<'_, BatchControl>) {
    control.0.store(true, Ordering::Release);
}

#[tauri::command]
pub fn open_output_directory(app: tauri::AppHandle, path: PathBuf) -> Result<(), String> {
    if !path.is_dir() {
        return Err("输出目录不存在".to_string());
    }
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|error| error.to_string())
}

fn task_error_to_string(e: TaskError) -> String {
    serde_json::to_string(&e).unwrap_or_else(|_| e.to_string_simple())
}

// =================== 设置持久化 (F-006) ===================

fn settings_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取 app_data_dir: {}", e))?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("settings.json"))
}

#[tauri::command]
pub fn get_settings(app: tauri::AppHandle) -> Result<AppSettings, String> {
    let _guard = SETTINGS_LOCK
        .lock()
        .map_err(|_| "设置锁不可用".to_string())?;
    let path = settings_path(&app)?;
    Ok(settings::load_settings_from(&path))
}

#[tauri::command]
pub fn save_last_config(app: tauri::AppHandle, config: ConversionConfig) -> Result<(), String> {
    let _guard = SETTINGS_LOCK
        .lock()
        .map_err(|_| "设置锁不可用".to_string())?;
    let path = settings_path(&app)?;
    let mut s = settings::load_settings_from(&path);
    s.last_config = config;
    settings::save_settings_to(&s, &path)
}

#[tauri::command]
pub fn save_auto_open_output(app: tauri::AppHandle, auto_open_output: bool) -> Result<(), String> {
    let _guard = SETTINGS_LOCK
        .lock()
        .map_err(|_| "设置锁不可用".to_string())?;
    let path = settings_path(&app)?;
    let mut s = settings::load_settings_from(&path);
    s.auto_open_output = auto_open_output;
    settings::save_settings_to(&s, &path)
}

#[tauri::command]
pub fn save_preset(
    app: tauri::AppHandle,
    name: String,
    config: ConversionConfig,
) -> Result<Preset, String> {
    let _guard = SETTINGS_LOCK
        .lock()
        .map_err(|_| "设置锁不可用".to_string())?;
    let path = settings_path(&app)?;
    let mut s = settings::load_settings_from(&path);
    let preset = Preset {
        id: uuid::Uuid::new_v4(),
        name,
        config,
    };
    s.presets.push(preset.clone());
    settings::save_settings_to(&s, &path)?;
    Ok(preset)
}

#[tauri::command]
pub fn delete_preset(app: tauri::AppHandle, preset_id: Uuid) -> Result<(), String> {
    let _guard = SETTINGS_LOCK
        .lock()
        .map_err(|_| "设置锁不可用".to_string())?;
    let path = settings_path(&app)?;
    let mut s = settings::load_settings_from(&path);
    // 保留至少一个预设（默认）
    if s.presets.len() <= 1 {
        return Err("至少保留一个预设".to_string());
    }
    s.presets.retain(|p| p.id != preset_id);
    settings::save_settings_to(&s, &path)
}
