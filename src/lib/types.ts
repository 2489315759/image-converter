// 与 Rust models.rs 镜像的 TypeScript 类型。serde 的 tag/content 序列化对应这里的判别联合。
// 修改 models.rs 时必须同步本文件。

export type ImageFormat = "Png" | "Jpeg" | "WebP" | "Bmp" | "Tiff" | "Heic";

export type TaskStatus =
  | "Pending"
  | "Processing"
  | "Completed"
  | "Failed"
  | "Skipped"
  | "Cancelled";

export type TaskError =
  | { kind: "DecodeError"; message: string }
  | { kind: "EncodeError"; message: string }
  | { kind: "UnsupportedFormat"; message: string }
  | { kind: "IoError"; message: string }
  | { kind: "DiskFull" }
  | { kind: "Cancelled" };

export type ResizeSpec =
  | { type: "None" }
  | { type: "Fit"; w: number; h: number }
  | { type: "Exact"; w: number; h: number }
  | { type: "Scale"; percent: number };

export type OverwritePolicy = "Skip" | "Overwrite" | "Rename";

export interface ConversionConfig {
  target_format: ImageFormat;
  resize: ResizeSpec;
  quality: number | null;
  keep_metadata: boolean;
  output_dir: string;
  overwrite: OverwritePolicy;
  advanced?: AdvancedOptions;
}

export interface ImageTask {
  id: string;
  source_path: string;
  source_format: ImageFormat;
  target_format: ImageFormat;
  status: TaskStatus;
  progress: number;
  error: TaskError | null;
  output_path: string | null;
  size_before: number;
  size_after: number | null;
  started_at: string | null;
  completed_at: string | null;
}

/// 前端生成 id 的批量任务输入，保证进度事件可回填到正确列表项。
export interface BatchInput {
  id: string;
  source_path: string;
}

/// Rust 推送的进度事件载荷（scheduler::TaskProgress 镜像）。
export interface TaskProgress {
  id: string;
  status: TaskStatus;
  output_path: string | null;
  size_before: number;
  size_after: number | null;
  error: TaskError | null;
}

/// 从文件扩展名猜测格式（仅用于 UI 展示，Rust 侧以实际解码为准）。
export function guessFormat(path: string): ImageFormat {
  const ext = path.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "png":
      return "Png";
    case "jpg":
    case "jpeg":
      return "Jpeg";
    case "webp":
      return "WebP";
    case "bmp":
      return "Bmp";
    case "tif":
    case "tiff":
      return "Tiff";
    case "heic":
      return "Heic";
    default:
      return "Png";
  }
}

/// 高级处理选项（F-004，实验性）。
export interface AdvancedOptions {
  grayscale: boolean;
  watermark: string | null;
  remove_background: boolean;
}

export interface Preset {
  id: string;
  name: string;
  config: ConversionConfig;
}

export interface AppSettings {
  last_config: ConversionConfig;
  presets: Preset[];
  auto_open_output: boolean;
}
