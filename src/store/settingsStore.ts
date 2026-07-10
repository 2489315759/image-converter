import { create } from "zustand";
import {
  deletePreset as ipcDeletePreset,
  getSettings as ipcGetSettings,
  saveLastConfig as ipcSaveLastConfig,
  saveAutoOpenOutput as ipcSaveAutoOpenOutput,
  savePreset as ipcSavePreset,
} from "../lib/ipc";
import type { AppSettings, ConversionConfig, Preset } from "../lib/types";

interface SettingsState {
  settings: AppSettings | null;
  loaded: boolean;

  /** 启动时调用，从 Rust 加载完整 AppSettings。 */
  load: () => Promise<void>;
  /** 持久化当前 last_config（设置变化时调用）。 */
  persistLastConfig: (config: ConversionConfig) => Promise<void>;
  persistAutoOpenOutput: (autoOpenOutput: boolean) => Promise<void>;
  /** 保存预设并刷新列表。 */
  savePreset: (name: string, config: ConversionConfig) => Promise<Preset>;
  /** 删除预设并刷新列表。 */
  removePreset: (presetId: string) => Promise<void>;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: null,
  loaded: false,

  load: async () => {
    try {
      const s = await ipcGetSettings();
      set({ settings: s, loaded: true });
    } catch (e) {
      console.error("加载设置失败:", e);
      set({ loaded: true });
    }
  },

  persistLastConfig: async (config) => {
    try {
      await ipcSaveLastConfig(config);
    } catch (e) {
      console.error("保存设置失败:", e);
    }
  },

  persistAutoOpenOutput: async (autoOpenOutput) => {
    try {
      await ipcSaveAutoOpenOutput(autoOpenOutput);
    } catch (e) {
      console.error("保存自动打开设置失败:", e);
    }
  },

  savePreset: async (name, config) => {
    const p = await ipcSavePreset(name, config);
    const cur = (await ipcGetSettings()) || null;
    set({ settings: cur });
    return p;
  },

  removePreset: async (presetId) => {
    await ipcDeletePreset(presetId);
    const cur = (await ipcGetSettings()) || null;
    set({ settings: cur });
  },
}));
