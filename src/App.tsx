import { useState } from "react";
import { homeDir } from "@tauri-apps/api/path";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import { TitleBar } from "./components/TitleBar";
import { DropZone } from "./components/DropZone";
import { convertOne } from "./lib/ipc";
import type { ConversionConfig, ImageFormat } from "./lib/types";

const FORMATS: ImageFormat[] = ["Jpeg", "Png", "WebP", "Bmp", "Tiff"];

function App() {
  const [path, setPath] = useState<string | null>(null);
  const [fmt, setFmt] = useState<ImageFormat>("Jpeg");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const handleFiles = (paths: string[]) => {
    setPath(paths[0]);
    setMsg("");
  };

  const pickOutputDir = async () => {
    const dir = await openDialog({ directory: true, multiple: false });
    if (typeof dir === "string") return dir;
    return null;
  };

  const doConvert = async () => {
    if (!path) return;
    setBusy(true);
    setMsg("转换中…");
    try {
      const outDir = (await pickOutputDir()) ?? (await homeDir());
      const config: ConversionConfig = {
        target_format: fmt,
        resize: { type: "None" },
        quality: 80,
        keep_metadata: false,
        output_dir: outDir,
        overwrite: "Rename",
      };
      const out = await convertOne(path, config);
      setMsg(`完成: ${out}`);
      // 完成后打开输出目录（ux-expert：输出后 SHOULD 自动打开输出目录）
      try {
        await openPath(outDir);
      } catch {
        /* 打开目录失败不阻断主流程 */
      }
    } catch (e) {
      setMsg(`失败: ${e}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <TitleBar />
      {path ? (
        <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 16, maxWidth: 560 }}>
          <div style={{ fontSize: 13, color: "var(--color-text-secondary)" }}>
            已选择：<span style={{ fontFamily: "var(--font-mono)" }}>{path}</span>
          </div>
          <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 500, color: "var(--color-text-secondary)" }}>
              输出格式
            </span>
            <select
              value={fmt}
              onChange={(e) => setFmt(e.target.value as ImageFormat)}
              style={inputStyle}
            >
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              onClick={doConvert}
              disabled={busy}
              style={{
                padding: "8px 18px",
                borderRadius: "var(--radius-sm)",
                border: "none",
                background: busy ? "var(--color-text-tertiary)" : "var(--color-accent)",
                color: "#fff",
                cursor: busy ? "not-allowed" : "pointer",
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              {busy ? "转换中…" : "开始转换"}
            </button>
            <button
              onClick={() => {
                setPath(null);
                setMsg("");
              }}
              style={{ ...inputStyle, background: "var(--color-canvas)" }}
            >
              重新选择
            </button>
          </div>
          {msg && (
            <div
              style={{
                fontSize: 12,
                color: msg.startsWith("失败") ? "var(--color-failed)" : "var(--color-text-secondary)",
                fontFamily: msg.startsWith("完成") ? "var(--font-mono)" : "inherit",
                wordBreak: "break-all",
              }}
            >
              {msg}
            </div>
          )}
        </div>
      ) : (
        <DropZone onFiles={handleFiles} />
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: "8px 10px",
  borderRadius: "var(--radius-sm)",
  border: "1px solid var(--color-border)",
  fontSize: 13,
  background: "var(--color-canvas)",
};

export default App;
