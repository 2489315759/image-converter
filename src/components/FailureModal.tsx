import { humanizeError } from "./FileRow";
import type { ImageTask } from "../lib/types";

interface FailureModalProps {
  failedTasks: ImageTask[];
  onRetryAll: () => void;
  onRetryOne: (id: string) => void;
  onClose: () => void;
}

function basename(p: string): string {
  const parts = p.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] ?? p;
}

/** 失败汇总模态覆盖层。保留主列表上下文，列出失败项 + 人话原因 + 单项/全部重试。 */
export function FailureModal({ failedTasks, onRetryAll, onRetryOne, onClose }: FailureModalProps) {
  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15,23,42,0.4)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 50,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        style={{
          width: 520,
          maxWidth: "92vw",
          maxHeight: "80vh",
          background: "var(--color-canvas)",
          borderRadius: "var(--radius-lg)",
          boxShadow: "var(--shadow-e3)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            padding: "18px 20px",
            borderBottom: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: "var(--radius-sm)",
              background: "var(--color-failed-soft)",
              color: "var(--color-failed)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontWeight: 700,
            }}
          >
            ✕
          </div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>转换失败汇总</div>
            <div style={{ fontSize: 12, color: "var(--color-text-tertiary)", marginTop: 1 }}>
              {failedTasks.length} 项转换失败 · 可单项或全部重试
            </div>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "8px 0" }}>
          {failedTasks.map((t) => (
            <div
              key={t.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "10px 20px",
                borderBottom: "1px solid var(--color-border)",
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 500,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                  title={t.source_path}
                >
                  {basename(t.source_path)}
                </div>
                <div style={{ fontSize: 12, color: "var(--color-failed)", marginTop: 2 }}>
                  {t.error ? humanizeError(t.error) : "未知错误"}
                </div>
              </div>
              <button
                onClick={() => onRetryOne(t.id)}
                style={{
                  padding: "6px 12px",
                  fontSize: 12,
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border-strong)",
                  background: "var(--color-canvas)",
                  cursor: "pointer",
                }}
              >
                重试
              </button>
            </div>
          ))}
        </div>

        <div
          style={{
            padding: "14px 20px",
            borderTop: "1px solid var(--color-border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background: "var(--color-subtle)",
          }}
        >
          <span style={{ fontSize: 11, color: "var(--color-text-tertiary)" }}>
            重试仅处理失败项，已完成项不受影响
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={onClose}
              style={{
                padding: "8px 14px",
                fontSize: 13,
                borderRadius: "var(--radius-sm)",
                border: "none",
                background: "transparent",
                color: "var(--color-text-secondary)",
                cursor: "pointer",
              }}
            >
              关闭
            </button>
            <button
              onClick={onRetryAll}
              style={{
                padding: "8px 14px",
                fontSize: 13,
                fontWeight: 500,
                borderRadius: "var(--radius-sm)",
                border: "none",
                background: "var(--color-accent)",
                color: "#fff",
                cursor: "pointer",
              }}
            >
              全部重试
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
