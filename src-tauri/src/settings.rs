use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::models::{ConversionConfig, ImageFormat, OverwritePolicy, ResizeSpec};

/// 用户预设：命名的 ConversionConfig。
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Preset {
    pub id: Uuid,
    pub name: String,
    pub config: ConversionConfig,
}

/// 应用设置：上次配置 + 用户预设列表 + 应用偏好。
/// 序列化为 JSON 存于 app_data_dir/settings.json。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub last_config: ConversionConfig,
    pub presets: Vec<Preset>,
    pub auto_open_output: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            last_config: default_config(),
            presets: vec![Preset {
                id: Uuid::nil(),
                name: "默认".to_string(),
                config: default_config(),
            }],
            auto_open_output: true,
        }
    }
}

fn default_config() -> ConversionConfig {
    ConversionConfig {
        target_format: ImageFormat::Jpeg,
        resize: ResizeSpec::None,
        quality: Some(80),
        keep_metadata: false,
        output_dir: PathBuf::new(),
        overwrite: OverwritePolicy::Rename,
        advanced: Default::default(),
    }
}

/// 应用偏好（窗口大小等，与 settings.json 分开，避免重置 settings 时丢失）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppPreferences {
    pub auto_open_output: bool,
}

impl Default for AppPreferences {
    fn default() -> Self {
        Self { auto_open_output: true }
    }
}

/// 原子写入 JSON：先写临时文件，再 rename 替换，避免崩溃损坏。
pub fn save_settings_to(settings: &AppSettings, path: &Path) -> Result<(), String> {
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, path).map_err(|e| e.to_string())?;
    Ok(())
}

/// 读取 settings.json。文件不存在或损坏时返回默认设置，不向上传播错误。
pub fn load_settings_from(path: &Path) -> AppSettings {
    match std::fs::read_to_string(path) {
        Ok(s) => serde_json::from_str(&s).unwrap_or_else(|e| {
            tracing::warn!("settings.json 解析失败 ({}): 使用默认值", e);
            AppSettings::default()
        }),
        Err(_) => AppSettings::default(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir() -> tempfile::TempDir {
        tempfile::tempdir().unwrap()
    }

    #[test]
    fn default_settings_includes_default_preset() {
        let s = AppSettings::default();
        assert_eq!(s.presets.len(), 1);
        assert_eq!(s.presets[0].name, "默认");
        assert!(s.auto_open_output);
    }

    #[test]
    fn save_and_load_roundtrip() {
        let dir = tmpdir();
        let path = dir.path().join("settings.json");
        let mut s = AppSettings::default();
        s.last_config.target_format = ImageFormat::WebP;
        s.last_config.quality = Some(60);
        s.presets.push(Preset {
            id: Uuid::new_v4(),
            name: "Web 优化".to_string(),
            config: s.last_config.clone(),
        });
        save_settings_to(&s, &path).unwrap();
        let loaded = load_settings_from(&path);
        assert_eq!(loaded.last_config.target_format, ImageFormat::WebP);
        assert_eq!(loaded.last_config.quality, Some(60));
        assert_eq!(loaded.presets.len(), 2);
        assert_eq!(loaded.presets[1].name, "Web 优化");
    }

    #[test]
    fn load_missing_file_returns_default() {
        let dir = tmpdir();
        let path = dir.path().join("nope.json");
        let s = load_settings_from(&path);
        assert_eq!(s.presets.len(), 1);
        assert_eq!(s.presets[0].name, "默认");
    }

    #[test]
    fn load_corrupt_file_returns_default() {
        let dir = tmpdir();
        let path = dir.path().join("corrupt.json");
        std::fs::write(&path, b"{ this is not valid json }").unwrap();
        let s = load_settings_from(&path);
        // 损坏降级：返回默认而非 panic
        assert_eq!(s.presets.len(), 1);
    }

    #[test]
    fn save_creates_tmp_then_renames_atomically() {
        // 验证 .tmp 临时文件被 rename，不残留
        let dir = tmpdir();
        let path = dir.path().join("settings.json");
        save_settings_to(&AppSettings::default(), &path).unwrap();
        assert!(path.exists());
        assert!(!dir.path().join("settings.json.tmp").exists());
    }

    #[test]
    fn save_then_modify_then_load_returns_latest() {
        let dir = tmpdir();
        let path = dir.path().join("settings.json");
        let mut s = AppSettings::default();
        s.last_config.quality = Some(10);
        save_settings_to(&s, &path).unwrap();
        s.last_config.quality = Some(90);
        save_settings_to(&s, &path).unwrap();
        let loaded = load_settings_from(&path);
        assert_eq!(loaded.last_config.quality, Some(90));
    }
}