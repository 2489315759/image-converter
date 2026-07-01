import { useEffect, useState } from "react";
import { homeDir } from "@tauri-apps/api/path";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import { TitleBar } from "./components/TitleBar";
import { DropZone } from "./components/DropZone";
import { FileList } from "./components/FileList";
import { FailureModal } from "./components/FailureModal";
import { setupTaskListener, useTaskStore } from "./store/taskStore";
import { convertBatch } from "./lib/ipc";
import type { ConversionConfig, ImageFormat } from "./lib/types";

const FORMATS: ImageFormat[] = ["Jpeg", "Png", "WebP", "Bmp", "Tiff"];

function App() {
  const tasks = useTaskStore((s) => s.tasks);
  const isConverting = useTaskStore((s) => s.isConverting);
  const addSources = useTaskStore((s) => s.addSources);
  const startConvert = useTaskStore((s) => s.startConvert);
  const retryFailed = useTaskStore((s) => s.retryFailed);
  const removeTask = useTaskStore((s) => s.removeTask);
  const clear = useTaskStore((s) => s.clear);

  const [fmt, setFmt] = useState<ImageFormat>("Jpeg");
  const [outputDir, setOutputDir] = useState<string | null>(null);
  const [showFailure, setShowFailure] = useState(false);

  // 挂载时订阅进度事件
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    setupTaskListener().then((u) => (unlisten = u));
    return () => unlisten?.();
  }, []);

  const buildConfig = async (): Promise<ConversionConfig> => ({
    target_format: fmt,
    resize: { type: "None" },
    quality: 80,
    keep_metadata: false,
    output_dir: outputDir ?? (await homeDir()),
    overwrite: "Rename",
  });

  const handleConvert = async () => {
    const config = await buildConfig();
    await startConvert(config);
    // 整批完成后，若有失败弹出汇总
    if (useTaskStore.getState().tasks.some((t) => t.status === "Failed")) {
      setShowFailure(true);
    } else {
      // 全部成功，打开输出目录
      try {
        await openPath(config.output_dir);
      } catch {
        /* 忽略 */
      }
    }
  };

  const handleRetryAll = async () => {
    const config = await buildConfig();
    setShowFailure(false);
    await retryFailed(config);
    if (useTaskStore.getState().tasks.some((t) => t.status === "Failed")) {
      setShowFailure(true);
    }
  };

  const handleRetryOne = async (id: string) => {
    // 单项重试：临时只重试该项。复用 retryFailed 逻辑不适用（它重试所有失败项）。
    // 这里直接对单项发起批量（仅含该项）。
    const config = await buildConfig();
    const task = useTaskStore.getState().tasks.find((t) => t.id === id);
    if (!task) return;
    // 将该项状态回 Pending
    useTaskStore.setState((s) => ({
      isConverting: true,
      tasks: s.tasks.map((t) =>
        t.id === id ? { ...t, status: "Pending" as const, progress: 0, error: null, output_path: null, size_after: null } : t,
      ),
    }));
    try {
      await convertBatch([{ id: task.id, source_path: task.source_path }], config);
    } finally {
      useTaskStore.setState({ isConverting: false });
    }
    if (!useTaskStore.getState().tasks.some((t) => t.status === "Failed")) {
      setShowFailure(false);
    }
  };

  const pickOutputDir = async () => {
    const dir = await openDialog({ directory: true, multiple: false });
    if (typeof dir === "string") setOutputDir(dir);
  };

  const continueAdd = async () => {
    const selected = await openDialog({
      multiple: true,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif", "heic"] }],
    });
    if (Array.isArray(selected)) addSources(selected, fmt);
    else if (typeof selected === "string") addSources([selected], fmt);
  };

  const failedTasks = tasks.filter((t) => t.status === "Failed");
  const done = tasks.filter((t) => t.status === "Completed").length;
  const hasTasks = tasks.length > 0;

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <TitleBar />
      {!hasTasks ? (
        <DropZone onFiles={(paths) => addSources(paths, fmt)} />
      ) : (
        <>
          {/* 操作栏 */}
          <div
            style={{
              height: 56,
              flexShrink: 0,
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "0 16px",
              borderBottom: "1px solid var(--color-border)",
            }}
          >
            <span style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
              已导入 <strong>{tasks.length}</strong> 张 · 完成 {done}
              {failedTasks.length > 0 && (
                <span style={{ color: "var(--color-failed)" }}> · 失败 {failedTasks.length}</span>
              )}
            </span>
            <div style={{ flex: 1 }} />
            <button onClick={continueAdd} style={ghostBtn}>
              继续添加
            </button>
            <button onClick={clear} disabled={isConverting} style={ghostBtn}>
              清空
            </button>
          </div>

          {/* 列表 */}
          <div style={{ flex: 1, minHeight: 0 }}>
            <FileList
              tasks={tasks}
              onRemove={removeTask}
              height={Math.max(200, (tasks.length > 8 ? 8 : tasks.length) * 56)}
            />
          </div>

          {/* 设置 + 转换 */}
          <div
            style={{
              flexShrink: 0,
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "12px 16px",
              borderTop: "1px solid var(--color-border)",
              background: "var(--color-subtle)",
            }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
              <span style={{ color: "var(--color-text-secondary)" }}>输出格式</span>
              <select value={fmt} onChange={(e) => setFmt(e.target.value as ImageFormat)} style={inputStyle}>
                {FORMATS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </label>
            <button onClick={pickOutputDir} style={inputStyle}>
              {outputDir ? `输出到: …${outputDir.slice(-24)}` : "选择输出目录"}
            </button>
            <div style={{ flex: 1 }} />
            {failedTasks.length > 0 && !isConverting && (
              <button onClick={() => setShowFailure(true)} style={ghostBtn}>
                查看失败 ({failedTasks.length})
              </button>
            )}
            <button
              onClick={handleConvert}
              disabled={isConverting || tasks.every((t) => t.status !== "Pending")}
              style={{
                padding: "8px 18px",
                borderRadius: "var(--radius-sm)",
                border: "none",
                background: isConverting ? "var(--color-text-tertiary)" : "var(--color-accent)",
                color: "#fff",
                cursor: isConverting ? "not-allowed" : "pointer",
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              {isConverting ? "转换中…" : "开始转换"}
            </button>
          </div>
        </>
      )}

      {showFailure && failedTasks.length > 0 && (
        <FailureModal
          failedTasks={failedTasks}
          onRetryAll={handleRetryAll}
          onRetryOne={handleRetryOne}
          onClose={() => setShowFailure(false)}
        />
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: "7px 10px",
  borderRadius: "var(--radius-sm)",
  border: "1px solid var(--color-border)",
  fontSize: 13,
  background: "var(--color-canvas)",
  cursor: "pointer",
};

const ghostBtn: React.CSSProperties = {
  padding: "7px 12px",
  borderRadius: "var(--radius-sm)",
  border: "1px solid var(--color-border-strong)",
  background: "var(--color-canvas)",
  cursor: "pointer",
  fontSize: 13,
};

export default App;
