import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

/**
 * 自定义标题栏：窗口控件统一在左侧（macOS 与 Windows 一致）。
 * 实现依赖 tauri.conf.json 中 decorations:false。
 * 容器带 data-tauri-drag-region 支持拖拽移动窗口；按钮显式关闭拖拽。
 */
export function TitleBar() {
  const win = getCurrentWindow();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    win.isMaximized().then(setMaximized).catch(() => {});
    win
      .onResized(() => {
        win.isMaximized().then(setMaximized).catch(() => {});
      })
      .then((u) => (unlisten = u));
    return () => unlisten?.();
  }, []);

  return (
    <div
      data-tauri-drag-region
      style={{
        height: 40,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "0 14px",
        background: "var(--color-subtle)",
        borderBottom: "1px solid var(--color-border)",
        userSelect: "none",
      }}
    >
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button
          onClick={() => win.close()}
          aria-label="关闭"
          style={dotBtn("#ff5f57")}
        />
        <button
          onClick={() => win.minimize()}
          aria-label="最小化"
          style={dotBtn("#febc2e")}
        />
        <button
          onClick={() => win.toggleMaximize()}
          aria-label="最大化"
          style={dotBtn(maximized ? "#28c840" : "#28c840")}
        />
      </div>
      <span
        style={{
          flex: 1,
          textAlign: "center",
          fontSize: 13,
          fontWeight: 600,
          color: "var(--color-text-secondary)",
        }}
      >
        图转 · Image Converter
      </span>
      <span style={{ width: 54 }} />
    </div>
  );
}

function dotBtn(bg: string): React.CSSProperties {
  return {
    width: 12,
    height: 12,
    borderRadius: "50%",
    background: bg,
    border: "none",
    cursor: "pointer",
    padding: 0,
  };
}
