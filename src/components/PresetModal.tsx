import type { Preset } from "../lib/types";

interface PresetModalProps {
  presets: Preset[];
  onClose: () => void;
  onDelete: (presetId: string) => Promise<void> | void;
}

function basename(p: string): string {
  if (!p) return "(未设置)";
  const parts = p.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] ?? p;
}

/** 预设管理模态：列出预设，支持删除（至少保留一个）。 */
export function PresetModal({ presets, onClose, onDelete }: PresetModalProps) {
  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, background: "rgba(15,23,42,0.4)",
        display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true"
        style={{
          width: 480, maxWidth: "92vw", maxHeight: "80vh",
          background: "var(--color-canvas)", borderRadius: "var(--radius-lg)",
          boxShadow: "var(--shadow-e3)", display: "flex", flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "18px 20px", borderBottom: "1px solid var(--color-border)", display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 32, height: 32, borderRadius: "var(--radius-sm)",
            background: "var(--color-accent-soft)", color: "var(--color-accent)",
            display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700,
          }}>★</div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>预设管理</div>
            <div style={{ fontSize: 12, color: "var(--color-text-tertiary)", marginTop: 1 }}>
              共 {presets.length} 个预设 · 至少保留一个
            </div>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "8px 0" }}>
          {presets.map((p) => (
            <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 20px", borderBottom: "1px solid var(--color-border)" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 500 }}>{p.name}</div>
                <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 2 }}>
                  {p.config.target_format} · 质量 {p.config.quality ?? "—"} · {basename(p.config.output_dir)}
                </div>
              </div>
              {presets.length > 1 && (
                <button
                  onClick={() => { if (confirm(`删除预设"${p.name}"?`)) onDelete(p.id); }}
                  style={{ padding: "5px 10px", fontSize: 12, borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border-strong)", background: "var(--color-canvas)", cursor: "pointer", color: "var(--color-failed)" }}
                >
                  删除
                </button>
              )}
            </div>
          ))}
        </div>

        <div style={{ padding: "14px 20px", borderTop: "1px solid var(--color-border)", display: "flex", justifyContent: "flex-end", background: "var(--color-subtle)" }}>
          <button onClick={onClose} style={{ padding: "8px 14px", fontSize: 13, borderRadius: "var(--radius-sm)", border: "none", background: "var(--color-accent)", color: "#fff", cursor: "pointer" }}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}