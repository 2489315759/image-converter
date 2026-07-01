import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { scanImages } from "../lib/ipc";

interface DropZoneProps {
  onFiles: (paths: string[]) => void;
}

/**
 * 拖拽区三态：空态（虚线框 + 引导 + 导入按钮兜底）/ 拖入悬停（高亮）。
 * 支持多文件拖入与"导入文件夹"递归扫描。
 */
export function DropZone({ onFiles }: DropZoneProps) {
  const [over, setOver] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => (f as File & { path?: string }).path)
      .filter((p): p is string => Boolean(p));
    if (paths.length) onFiles(paths);
  };

  const handleImportFiles = async () => {
    const selected = await open({
      multiple: true,
      filters: [
        {
          name: "Images",
          extensions: ["png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif", "heic"],
        },
      ],
    });
    if (Array.isArray(selected)) onFiles(selected);
    else if (typeof selected === "string") onFiles([selected]);
  };

  const handleImportFolder = async () => {
    const dir = await open({ directory: true, multiple: false });
    if (typeof dir === "string") {
      const images = await scanImages(dir);
      if (images.length) onFiles(images);
    }
  };

  return (
    <div
      className="dropzone"
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={handleDrop}
      style={{
        flex: 1,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 32,
      }}
    >
      <div
        className={`dz-box${over ? " over" : ""}`}
        style={{
          border: `2px dashed ${
            over ? "var(--color-accent)" : "var(--color-border-strong)"
          }`,
          borderRadius: "var(--radius-lg)",
          padding: 40,
          textAlign: "center",
          background: over ? "var(--color-accent-soft)" : "var(--color-subtle)",
          maxWidth: 560,
          width: "100%",
          transition: "border-color .15s, background .15s",
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 600 }}>将图片拖到这里</div>
        <div style={{ fontSize: 12, color: "var(--color-text-tertiary)", margin: "8px 0 12px" }}>
          支持批量导入，可拖入多张或整个文件夹。所有处理均在本地完成，不上传任何文件。
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginBottom: 16 }}>
          {["PNG", "JPG", "WebP", "BMP", "TIFF"].map((f) => (
            <span key={f} style={{ fontSize: 11, fontWeight: 500, color: "var(--color-text-secondary)", background: "var(--color-canvas)", border: "1px solid var(--color-border)", padding: "2px 8px", borderRadius: 999 }}>
              {f}
            </span>
          ))}
          <span style={{ fontSize: 11, fontWeight: 500, color: "var(--color-warning)", background: "var(--color-warning-soft)", border: "1px solid var(--color-warning)", padding: "2px 8px", borderRadius: 999 }}>
            HEIC · 实验
          </span>
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
          <button onClick={handleImportFiles} style={btnStyle}>导入图片</button>
          <button onClick={handleImportFolder} style={btnStyle}>导入文件夹</button>
        </div>
      </div>
    </div>
  );
}

const btnStyle: React.CSSProperties = {
  padding: "8px 14px",
  borderRadius: "var(--radius-sm)",
  border: "1px solid var(--color-border-strong)",
  background: "var(--color-canvas)",
  cursor: "pointer",
  fontSize: 13,
};
