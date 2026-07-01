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
