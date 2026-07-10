import { convertFileSrc } from "@tauri-apps/api/core";
import { useState } from "react";
import type { ImageTask, TaskError } from "../lib/types";

/** 技术错误 → 人话表达（ux-expert 分析 §6.2）。避免向普通用户暴露堆栈/错误码。 */
export function humanizeError(error: TaskError): string {
  switch (error.kind) {
    case "DecodeError":
      return "这张图可能已损坏，无法读取";
    case "EncodeError":
      return "转换失败，请尝试其他输出格式";
    case "UnsupportedFormat":
      return "暂不支持这种格式";
    case "IoError":
      return "文件读写失败，请检查权限或磁盘";
    case "DiskFull":
      return "磁盘空间不足";
    case "Cancelled":
      return "已取消";
  }
}

const STATUS_META: Record<
  ImageTask["status"],
  { label: string; color: string; bg: string; icon: string }
> = {
  Pending: { label: "待转", color: "var(--color-text-secondary)", bg: "var(--color-pending-soft)", icon: "○" },
  Processing: { label: "进行中", color: "var(--color-processing)", bg: "var(--color-processing-soft)", icon: "◐" },
  Completed: { label: "完成", color: "var(--color-complete)", bg: "var(--color-complete-soft)", icon: "✓" },
  Failed: { label: "失败", color: "var(--color-failed)", bg: "var(--color-failed-soft)", icon: "✕" },
  Skipped: { label: "跳过", color: "var(--color-text-secondary)", bg: "var(--color-pending-soft)", icon: "↷" },
  Cancelled: { label: "取消", color: "var(--color-text-secondary)", bg: "var(--color-pending-soft)", icon: "⊘" },
};

function basename(p: string): string {
  const parts = p.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] ?? p;
}

function fmtSize(bytes: number | null): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function extBadge(fmt: string): { text: string; bg: string } {
  const map: Record<string, string> = {
    Png: "#0ea5e9",
    Jpeg: "#f59e0b",
    WebP: "#22c55e",
    Bmp: "#8b5cf6",
    Tiff: "#ec4899",
    Heic: "#ef4444",
  };
  return { text: fmt.toUpperCase(), bg: map[fmt] ?? "#64748b" };
}

export function FileRow({
  task,
  onRetry,
  onRemove,
  onOpenOutput,
}: {
  task: ImageTask;
  onRetry?: (id: string) => void;
  onRemove?: (id: string) => void;
  onOpenOutput?: (path: string) => void;
}) {
  const [previewFailed, setPreviewFailed] = useState(false);
  const meta = STATUS_META[task.status];
  const isFailed = task.status === "Failed";
  const badge = extBadge(task.source_format);
  const outBadge = extBadge(task.target_format);

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "40px 1fr auto auto auto 28px",
        alignItems: "center",
        gap: 12,
        padding: "8px 16px",
        borderBottom: "1px solid var(--color-border)",
        background: isFailed ? "var(--color-failed-soft)" : "transparent",
      }}
    >
      <div style={{ width: 40, height: 40, borderRadius: "var(--radius-sm)", overflow: "hidden", background: badge.bg }}>
        {previewFailed ? (
          <div style={{ height: "100%", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700 }}>
            {badge.text}
          </div>
        ) : (
          <img
            src={convertFileSrc(task.source_path)}
            alt=""
            onError={() => setPreviewFailed(true)}
            style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }}
          />
        )}
      </div>
      <div style={{ minWidth: 0 }}>
        <div
          style={{
            fontSize: 13,
            fontWeight: 500,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
          title={task.source_path}
        >
          {basename(task.source_path)}
        </div>
        {isFailed && task.error && (
          <div style={{ fontSize: 11, color: "var(--color-failed)", marginTop: 2 }}>
            {humanizeError(task.error)}
          </div>
        )}
      </div>
      <div style={{ fontSize: 12, color: "var(--color-text-secondary)", fontFamily: "var(--font-mono)" }}>
        {badge.text} <span style={{ color: "var(--color-text-tertiary)" }}>→</span>{" "}
        <strong style={{ color: "var(--color-accent)" }}>{outBadge.text}</strong>
      </div>
      <div style={{ fontSize: 12, color: "var(--color-text-secondary)", fontFamily: "var(--font-mono)", textAlign: "right", minWidth: 96 }}>
        {task.size_after ? (
          <>
            <span style={{ color: "var(--color-text-tertiary)" }}>{fmtSize(task.size_before)}</span>{" "}
            <span style={{ color: "var(--color-text-tertiary)" }}>→</span>{" "}
            <span style={{ color: "var(--color-complete)", fontWeight: 600 }}>{fmtSize(task.size_after)}</span>
          </>
        ) : task.size_before ? (
          fmtSize(task.size_before)
        ) : (
          "—"
        )}
      </div>
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 5,
          fontSize: 11,
          fontWeight: 600,
          padding: "3px 9px",
          borderRadius: "var(--radius-pill)",
          background: meta.bg,
          color: meta.color,
          whiteSpace: "nowrap",
        }}
      >
        <span style={{ display: "inline-block", animation: task.status === "Processing" ? "spin 1s linear infinite" : undefined }}>
          {meta.icon}
        </span>
        {meta.label}
      </span>
      <div style={{ display: "flex", justifyContent: "center" }}>
        {isFailed && onRetry && (
          <button
            onClick={() => onRetry(task.id)}
            title="重试"
            style={{
              width: 24,
              height: 24,
              border: "none",
              background: "transparent",
              color: "var(--color-text-tertiary)",
              borderRadius: "var(--radius-sm)",
              cursor: "pointer",
              fontSize: 14,
            }}
          >
            ↻
          </button>
        )}
        {task.status === "Completed" && task.output_path && onOpenOutput && (
          <button
            onClick={() => onOpenOutput(task.output_path!)}
            title="打开输出文件"
            aria-label="打开输出文件"
            style={{
              width: 24,
              height: 24,
              border: "none",
              background: "transparent",
              color: "var(--color-text-tertiary)",
              borderRadius: "var(--radius-sm)",
              cursor: "pointer",
              fontSize: 14,
            }}
          >
            ↗
          </button>
        )}
        {!isFailed && onRemove && task.status !== "Processing" && (
          <button
            onClick={() => onRemove(task.id)}
            title="移除"
            style={{
              width: 24,
              height: 24,
              border: "none",
              background: "transparent",
              color: "var(--color-text-tertiary)",
              borderRadius: "var(--radius-sm)",
              cursor: "pointer",
              fontSize: 14,
            }}
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
}
