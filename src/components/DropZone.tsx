import { useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";

interface DropZoneProps {
  onFiles: (paths: string[]) => void;
}

/**
 * 拖拽区三态：空态（虚线框 + 引导 + 导入按钮兜底）/ 拖入悬停（高亮）/ 收起窄条（由父组件控制，本组件仅空态）。
 * 文件选择对话框为拖拽的无障碍兜底通道（触摸板/键盘用户）。
 */
export function DropZone({ onFiles }: DropZoneProps) {
  const [over, setOver] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setOver(false);
    // Tauri 的拖拽事件会在 File 对象上附加 path 字段（标准浏览器无此字段）
    const paths = Array.from(e.dataTransfer.files)
      .map((f) => (f as File & { path?: string }).path)
      .filter((p): p is string => Boolean(p));
    if (paths.length) onFiles(paths);
  };

  const handleImport = async () => {
    const selected = await open({
      multiple: false,
      filters: [
        {
          name: "Images",
          extensions: ["png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif"],
        },
      ],
    });
    if (typeof selected === "string") onFiles([selected]);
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
        <div style={{ fontSize: 15, fontWeight: 600 }}>
          将图片拖到这里
        </div>
        <div
          style={{
            fontSize: 12,
            color: "var(--color-text-tertiary)",
            margin: "8px 0 16px",
          }}
        >
          支持 PNG / JPG / WebP / BMP / TIFF，可拖入单张图片
        </div>
        <button
          onClick={handleImport}
          style={{
            padding: "8px 14px",
            borderRadius: "var(--radius-sm)",
            border: "1px solid var(--color-border-strong)",
            background: "var(--color-canvas)",
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          导入图片
        </button>
      </div>
    </div>
  );
}
