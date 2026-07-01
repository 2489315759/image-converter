import { invoke } from "@tauri-apps/api/core";
import type { ConversionConfig } from "./types";

/** 调用 Rust convert_one 命令。返回输出文件路径；失败时返回序列化的 TaskError 字符串。 */
export const convertOne = (source: string, config: ConversionConfig): Promise<string> =>
  invoke<string>("convert_one", { source, config });
