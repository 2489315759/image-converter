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
      onMouseDown={(event) => {
        if ((event.target as HTMLElement).closest("button")) return;
        win.startDragging().catch(() => {});
      }}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest("button")) return;
        win.toggleMaximize().catch(() => {});
      }}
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
      <div style={{ display: "flex", gap: 2, alignItems: "center", width: 90 }}>
        <button
          className="window-control window-control-close"
          onClick={() => win.close()}
          aria-label="关闭窗口"
          title="关闭"
          style={windowBtn(true)}
        >
          <WindowControlIcon type="close" />
        </button>
        <button
          className="window-control"
          onClick={() => win.minimize()}
          aria-label="最小化窗口"
          title="最小化"
          style={windowBtn()}
        >
          <WindowControlIcon type="minimize" />
        </button>
        <button
          className="window-control"
          onClick={() => win.toggleMaximize()}
          aria-label={maximized ? "还原窗口" : "最大化窗口"}
          title={maximized ? "还原" : "最大化"}
          style={windowBtn()}
        >
          <WindowControlIcon type={maximized ? "restore" : "maximize"} />
        </button>
      </div>
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 7,
          fontSize: 13,
          fontWeight: 600,
          color: "var(--color-text-secondary)",
        }}
      >
        <AppIcon />
        <span>图转 · Image Converter</span>
      </div>
      <span style={{ width: 90 }} />
    </div>
  );
}

function AppIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect width="16" height="16" rx="4" fill="#6366f1" />
      <path d="M3 11 6.1 7.8l2.1 2.1 1.5-1.5L13 11H3Z" fill="#fff" />
      <circle cx="5.1" cy="5.3" r="1.1" fill="#c7d2fe" />
    </svg>
  );
}

function windowBtn(isClose = false): React.CSSProperties {
  return {
    width: 28,
    height: 28,
    borderRadius: "var(--radius-sm)",
    background: "transparent",
    border: "none",
    cursor: "pointer",
    padding: 0,
    color: isClose ? "#e11d48" : "var(--color-text-secondary)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  };
}

function WindowControlIcon({ type }: { type: "close" | "minimize" | "maximize" | "restore" }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      {type === "close" && <path {...common} d="m7.5 7.5 9 9m0-9-9 9" />}
      {type === "minimize" && <path {...common} d="M7.25 15.5h9.5" />}
      {type === "maximize" && <rect {...common} x="7" y="7" width="10" height="10" rx="1.5" />}
      {type === "restore" && <><rect {...common} x="9" y="7" width="8" height="8" rx="1.25" /><path {...common} d="M7 10v7h7" /></>}
    </svg>
  );
}
