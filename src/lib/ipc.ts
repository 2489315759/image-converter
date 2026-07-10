import { invoke } from "@tauri-apps/api/core";
import type { AppSettings, BatchInput, ConversionConfig, Preset } from "./types";

/** 调用 Rust convert_one 命令。返回输出文件路径；失败时返回序列化的 TaskError 字符串。 */
export const convertOne = (source: string, config: ConversionConfig): Promise<string> =>
  invoke<string>("convert_one", { source, config });

/** 批量转换命令。进度通过 "task://progress" 事件推送，本 Promise 在整批完成后 resolve。 */
export const convertBatch = (
  tasks: BatchInput[],
  config: ConversionConfig,
  maxConcurrency?: number,
): Promise<void> =>
  invoke<void>("convert_batch", {
    tasks,
    config,
    maxConcurrency: maxConcurrency ?? null,
  });

export const cancelBatch = (): Promise<void> => invoke<void>("cancel_batch");

export const openOutputDirectory = (path: string): Promise<void> =>
  invoke<void>("open_output_directory", { path });

/** 递归扫描目录下的图片文件路径（供"导入文件夹"使用）。 */
export const scanImages = (dir: string): Promise<string[]> =>
  invoke<string[]>("scan_images", { dir });

/** 将拖入的文件和文件夹统一展开为受支持的图片路径。 */
export const expandImageSources = async (paths: string[]): Promise<string[]> => {
  const groups = await Promise.all(paths.map(scanImages));
  return [...new Set(groups.flat())];
};

// =================== 设置持久化 (F-006) ===================

export const getSettings = (): Promise<AppSettings> => invoke<AppSettings>("get_settings");

export const saveLastConfig = (config: ConversionConfig): Promise<void> =>
  invoke<void>("save_last_config", { config });

export const saveAutoOpenOutput = (autoOpenOutput: boolean): Promise<void> =>
  invoke<void>("save_auto_open_output", { autoOpenOutput });

export const savePreset = (name: string, config: ConversionConfig): Promise<Preset> =>
  invoke<Preset>("save_preset", { name, config });

export const deletePreset = (presetId: string): Promise<void> =>
  invoke<void>("delete_preset", { presetId });
