import { useEffect, useMemo, useRef, useState } from "react";
import { dirname } from "@tauri-apps/api/path";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import { TitleBar } from "./components/TitleBar";
import { DropZone } from "./components/DropZone";
import { FileList } from "./components/FileList";
import { FailureModal } from "./components/FailureModal";
import { PresetModal } from "./components/PresetModal";
import { setupTaskListener, useTaskStore } from "./store/taskStore";
import { useSettingsStore } from "./store/settingsStore";
import { convertBatch, expandImageSources, openOutputDirectory } from "./lib/ipc";
import type {
  AdvancedOptions,
  ConversionConfig,
  ImageFormat,
  ResizeSpec,
} from "./lib/types";
import "./styles/tokens.css";

type ResizeMode = "orig" | "fit" | "scale";
const RESIZE_MODES: { value: ResizeMode; label: string }[] = [
  { value: "orig", label: "原图" },
  { value: "fit", label: "适应" },
  { value: "scale", label: "百分比" },
];

function buildResize(mode: ResizeMode, maxW: number, scalePct: number): ResizeSpec {
  if (mode === "fit" && maxW > 0) return { type: "Fit", w: maxW, h: maxW };
  if (mode === "scale" && scalePct > 0 && scalePct < 100) return { type: "Scale", percent: scalePct };
  return { type: "None" };
}

function defaultAdvanced(): AdvancedOptions {
  return { grayscale: false, watermark: null, remove_background: false };
}

function App() {
  const tasks = useTaskStore((s) => s.tasks);
  const isConverting = useTaskStore((s) => s.isConverting);
  const addSources = useTaskStore((s) => s.addSources);
  const startConvert = useTaskStore((s) => s.startConvert);
  const reconvertAll = useTaskStore((s) => s.reconvertAll);
  const retryFailed = useTaskStore((s) => s.retryFailed);
  const removeTask = useTaskStore((s) => s.removeTask);
  const clear = useTaskStore((s) => s.clear);
  const cancelConvert = useTaskStore((s) => s.cancelConvert);

  const settings = useSettingsStore((s) => s.settings);
  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const loadSettings = useSettingsStore((s) => s.load);
  const persistLastConfig = useSettingsStore((s) => s.persistLastConfig);
  const persistAutoOpenOutput = useSettingsStore((s) => s.persistAutoOpenOutput);
  const savePreset = useSettingsStore((s) => s.savePreset);
  const removePreset = useSettingsStore((s) => s.removePreset);

  // UI 状态（从 settings.last_config 初始化，启动时填充）
  const [fmt, setFmt] = useState<ImageFormat>("Jpeg");
  const [quality, setQuality] = useState(80);
  const [resizeMode, setResizeMode] = useState<ResizeMode>("orig");
  const [maxW, setMaxW] = useState(1920);
  const [scalePct, setScalePct] = useState(50);
  const [outputDir, setOutputDir] = useState<string | null>(null);
  const [autoOpen, setAutoOpen] = useState(true);
  const [advanced, setAdvanced] = useState<AdvancedOptions>(defaultAdvanced());
  const [showFailure, setShowFailure] = useState(false);
  const [outputOpenError, setOutputOpenError] = useState<string | null>(null);
  const [showPresetModal, setShowPresetModal] = useState(false);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);

  // 启动：监听任务事件 + 加载设置
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    setupTaskListener().then((u) => (unlisten = u));
    loadSettings();
    return () => unlisten?.();
  }, []);

  // Windows 文件资源管理器拖入由 Tauri 原生事件提供路径；浏览器 DataTransfer
  // 在桌面 WebView 中不保证包含 path，因此在空状态和任务列表状态都在此处理。
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWindow()
      .onDragDropEvent((event) => {
        if (event.payload.type !== "drop") return;
        expandImageSources(event.payload.paths)
          .then((images) => {
            if (images.length) addSources(images, fmt);
          })
          .catch((error) => console.error("导入拖入内容失败:", error));
      })
      .then((handler) => (unlisten = handler));
    return () => unlisten?.();
  }, [addSources, fmt]);

  // 设置加载完成后填充 UI 状态
  const lastAppliedSettingsId = useRef<string | null>(null);
  useEffect(() => {
    if (!settingsLoaded || !settings) return;
    if (lastAppliedSettingsId.current === settings.last_config.target_format) return;
    lastAppliedSettingsId.current = settings.last_config.target_format;
    const c = settings.last_config;
    setFmt(c.target_format);
    setQuality(c.quality ?? 80);
    if (c.resize.type === "Fit") { setResizeMode("fit"); setMaxW(c.resize.w); }
    else if (c.resize.type === "Scale") { setResizeMode("scale"); setScalePct(c.resize.percent); }
    else { setResizeMode("orig"); }
    if (c.output_dir) setOutputDir(c.output_dir);
    if (c.advanced) setAdvanced(c.advanced);
    setAutoOpen(settings.auto_open_output);
  }, [settingsLoaded, settings]);

  const buildConfig = useMemo(() => async (): Promise<ConversionConfig> => ({
    target_format: fmt,
    resize: buildResize(resizeMode, maxW, scalePct),
    quality: fmt === "Jpeg" || fmt === "WebP" ? quality : null,
    output_dir: outputDir ?? "",
    overwrite: "Rename",
    advanced: { ...advanced, watermark: null },
  }), [fmt, quality, resizeMode, maxW, scalePct, outputDir, advanced]);

  // 设置变化时持久化（防抖）
  const persistTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!settingsLoaded) return;
    if (persistTimer.current) clearTimeout(persistTimer.current);
    persistTimer.current = setTimeout(() => {
      buildConfig().then((config) => persistLastConfig(config));
    }, 500);
    return () => { if (persistTimer.current) clearTimeout(persistTimer.current); };
  }, [fmt, quality, resizeMode, maxW, scalePct, advanced, settingsLoaded, buildConfig, persistLastConfig]);

  const handleConvert = async () => {
    setOutputOpenError(null);
    const config = await buildConfig();
    const state = useTaskStore.getState();
    const hasPending = state.tasks.some((t) => t.status === "Pending");
    if (hasPending) await startConvert(config);
    else if (state.tasks.some((t) => t.status === "Failed")) await retryFailed(config);
    else await reconvertAll(config);
    const finalState = useTaskStore.getState();
    if (finalState.tasks.some((t) => t.status === "Failed")) {
      setShowFailure(true);
    } else if (autoOpen) {
      try {
        const outputPath = finalState.tasks.find((task) => task.output_path)?.output_path
          ?? state.tasks[0]?.source_path;
        const destination = config.output_dir || (outputPath ? await dirname(outputPath) : "");
        if (destination) await openOutputDirectory(destination);
      } catch {
        setOutputOpenError("转换已完成，但无法自动打开输出目录。");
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
    const config = await buildConfig();
    const task = useTaskStore.getState().tasks.find((t) => t.id === id);
    if (!task) return;
    useTaskStore.setState((s) => ({
      isConverting: true,
      tasks: s.tasks.map((t) =>
        t.id === id ? { ...t, status: "Pending" as const, error: null, output_path: null, size_after: null } : t,
      ),
    }));
    try { await convertBatch([{ id: task.id, source_path: task.source_path }], config); }
    finally { useTaskStore.setState({ isConverting: false }); }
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
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "bmp", "tiff", "tif"] }],
    });
    if (Array.isArray(selected)) addSources(selected, fmt);
    else if (typeof selected === "string") addSources([selected], fmt);
  };

  const handleContinueDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const paths = Array.from(e.dataTransfer.files)
      .map((file) => (file as File & { path?: string }).path)
      .filter((path): path is string => Boolean(path));
    const images = await expandImageSources(paths);
    if (images.length) addSources(images, fmt);
  };

  const handleClear = () => {
    if (confirm(`确认清空当前 ${tasks.length} 个任务吗？`)) clear();
  };

  const handleApplyPreset = async (presetId: string) => {
    if (!settings) return;
    const p = settings.presets.find((x) => x.id === presetId);
    if (!p) return;
    setSelectedPresetId(presetId);
    const c = p.config;
    setFmt(c.target_format);
    setQuality(c.quality ?? 80);
    if (c.resize.type === "Fit") { setResizeMode("fit"); setMaxW(c.resize.w); }
    else if (c.resize.type === "Scale") { setResizeMode("scale"); setScalePct(c.resize.percent); }
    else { setResizeMode("orig"); }
    if (c.advanced) setAdvanced(c.advanced);
    if (c.output_dir) setOutputDir(c.output_dir);
  };

  const failedTasks = tasks.filter((t) => t.status === "Failed");
  const done = tasks.filter((t) => t.status === "Completed").length;
  const skipped = tasks.filter((t) => t.status === "Skipped").length;
  const cancelled = tasks.filter((t) => t.status === "Cancelled").length;
  const settled = done + skipped + failedTasks.length + cancelled;
  const pendingCount = tasks.filter((t) => t.status === "Pending").length;
  const hasTasks = tasks.length > 0;
  const showQuality = fmt === "Jpeg" || fmt === "WebP";
  const presets = settings?.presets ?? [];

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <TitleBar />
      {hasTasks ? (
        <>
          <div
            onClick={continueAdd}
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleContinueDrop}
            style={{
              height: 28, flexShrink: 0, display: "flex", alignItems: "center",
              justifyContent: "center", gap: 6, fontSize: 12,
              color: "var(--color-text-tertiary)",
              borderBottom: "1px dashed var(--color-border)",
              background: "var(--color-subtle)", cursor: "pointer",
            }}
          >
            + 继续拖入图片或文件夹
          </div>

          <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
              <div
                style={{
                  display: "flex", alignItems: "center", gap: 12,
                  padding: "10px 16px", borderBottom: "1px solid var(--color-border)",
                  background: "var(--color-subtle)", flexShrink: 0,
                }}
              >
                <span style={{ fontSize: 12, color: "var(--color-text-secondary)", whiteSpace: "nowrap" }}>
                  已导入 <strong style={{ color: "var(--color-text-primary)" }}>{tasks.length}</strong> 张 · 完成 {done}
                  {skipped > 0 && <span> · 跳过 {skipped}</span>}
                  {cancelled > 0 && <span> · 已取消 {cancelled}</span>}
                  {failedTasks.length > 0 && (
                    <span style={{ color: "var(--color-failed)", fontWeight: 600 }}> · 失败 {failedTasks.length}</span>
                  )}
                </span>
                <div style={{ flex: 1, height: 4, background: "var(--color-muted)", borderRadius: 999, overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${tasks.length ? (settled / tasks.length) * 100 : 0}%`,
                      height: "100%", background: "var(--color-accent)", transition: "width .3s",
                    }}
                  />
                </div>
                {isConverting && <button onClick={cancelConvert} style={ghostBtn}>取消转换</button>}
                <button onClick={handleClear} disabled={isConverting} style={ghostBtn}>清空</button>
              </div>

              <div style={{ flex: 1, minHeight: 0 }}>
                <FileList
                  tasks={tasks}
                  onRemove={removeTask}
                  onOpenOutput={(path) => { openPath(path).catch(() => {}); }}
                  height={Math.max(200, Math.min(tasks.length, 8) * 56)}
                />
              </div>

              <div
                style={{
                  flexShrink: 0, padding: "12px 16px",
                  borderTop: "1px solid var(--color-border)",
                  background: "var(--color-canvas)",
                  display: "flex", justifyContent: "flex-end", gap: 10,
                }}
              >
                {failedTasks.length > 0 && !isConverting && (
                  <button onClick={() => setShowFailure(true)} style={ghostBtn}>
                    查看失败 ({failedTasks.length})
                  </button>
                )}
                {outputOpenError && (
                  <span style={{ alignSelf: "center", fontSize: 12, color: "var(--color-failed)" }}>
                    {outputOpenError}
                  </span>
                )}
                <button
                  onClick={handleConvert}
                  disabled={isConverting || tasks.length === 0}
                  style={{
                    padding: "8px 18px", borderRadius: "var(--radius-sm)",
                    border: "none",
                    background: isConverting || tasks.length === 0 ? "var(--color-text-tertiary)" : "var(--color-accent)",
                    color: "#fff",
                    cursor: isConverting || tasks.length === 0 ? "not-allowed" : "pointer",
                    fontSize: 13, fontWeight: 500, minWidth: 120,
                  }}
                >
                  {isConverting
                    ? "转换中…"
                    : pendingCount > 0
                      ? `转换剩余 ${pendingCount} 张`
                      : failedTasks.length > 0
                        ? `重试失败 ${failedTasks.length} 张`
                        : "全部重新转换"}
                </button>
              </div>
            </div>

            <aside
              style={{
                width: 300, flexShrink: 0,
                borderLeft: "1px solid var(--color-border)",
                background: "var(--color-subtle)",
                overflow: "hidden", display: "flex", flexDirection: "column", minHeight: 0,
              }}
            >
              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 18 }}>
                {/* 预设 */}
                <div style={setGroup}>
                  <div style={setTitle}>预设</div>
                  <select
                    value={selectedPresetId ?? ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === "__manage__") setShowPresetModal(true);
                      else if (v) handleApplyPreset(v);
                    }}
                    style={selectStyle}
                  >
                    <option value="">— 选择预设应用 —</option>
                    {presets.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                    <option value="__manage__">管理预设…</option>
                  </select>
                  <button
                    onClick={async () => {
                      const name = prompt("保存当前设置为预设，名称：");
                      if (!name?.trim()) return;
                      const config = await buildConfig();
                      await savePreset(name.trim(), config);
                    }}
                    style={ghostBtn}
                  >
                    保存当前为预设
                  </button>
                </div>

                {/* 输出 */}
                <div style={setGroup}>
                  <div style={setTitle}>输出</div>
                  <div style={field}>
                    <label style={fieldLabel}>输出格式</label>
                    <select value={fmt} onChange={(e) => setFmt(e.target.value as ImageFormat)} style={selectStyle}>
                      <option>Jpeg</option>
                      <option>Png</option>
                      <option>WebP</option>
                      <option>Bmp</option>
                      <option>Tiff</option>
                    </select>
                    {fmt === "WebP" && (
                      <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 2 }}>
                        WebP 有损压缩（质量越低体积越小）
                      </div>
                    )}
                    {(fmt === "Png" || fmt === "Bmp" || fmt === "Tiff") && (
                      <div style={{ fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 2 }}>
                        无损格式，质量参数不适用
                      </div>
                    )}
                  </div>
                  {showQuality && (
                    <div style={field}>
                      <label style={fieldLabel}>
                        <span>质量</span>
                        <span style={fieldValue}>{quality}</span>
                      </label>
                      <input
                        type="range" min={1} max={100} value={quality}
                        onChange={(e) => setQuality(Number(e.target.value))}
                        style={{ width: "100%", accentColor: "var(--color-accent)" }}
                      />
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--color-text-tertiary)", marginTop: 2 }}>
                        <span>低压缩</span><span>高压缩</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 尺寸 */}
                <div style={setGroup}>
                  <div style={setTitle}>尺寸</div>
                  <div style={field}>
                    <label style={fieldLabel}>缩放模式</label>
                    <div style={segStyle}>
                      {RESIZE_MODES.map((m) => (
                        <button
                          key={m.value}
                          onClick={() => setResizeMode(m.value)}
                          style={{ ...segBtn, background: resizeMode === m.value ? "var(--color-canvas)" : "transparent", color: resizeMode === m.value ? "var(--color-text-primary)" : "var(--color-text-secondary)", boxShadow: resizeMode === m.value ? "var(--shadow-e1)" : "none" }}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {resizeMode === "fit" && (
                    <div style={field}>
                      <label style={fieldLabel}>最大宽度 (px)</label>
                      <input type="number" value={maxW} min={1} onChange={(e) => setMaxW(Number(e.target.value))} style={inputStyle} />
                    </div>
                  )}
                  {resizeMode === "scale" && (
                    <div style={field}>
                      <label style={fieldLabel}>
                        <span>缩放百分比</span>
                        <span style={fieldValue}>{scalePct}%</span>
                      </label>
                      <input type="range" min={1} max={100} value={scalePct} onChange={(e) => setScalePct(Number(e.target.value))} style={{ width: "100%", accentColor: "var(--color-accent)" }} />
                    </div>
                  )}
                </div>

                {/* 高级处理（F-004，实验） */}
                <div style={setGroup}>
                  <div style={setTitle}>
                    高级处理 <span style={{ fontSize: 10, fontWeight: 600, color: "var(--color-warning)", background: "var(--color-warning-soft)", padding: "1px 6px", borderRadius: 999, marginLeft: 6 }}>实验</span>
                  </div>
                  <div style={switchRow}>
                    <span style={switchLbl}>黑白化</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={advanced.grayscale}
                      aria-label="黑白化"
                      onClick={() => setAdvanced({ ...advanced, grayscale: !advanced.grayscale })}
                      style={{ ...switchTrack, background: advanced.grayscale ? "var(--color-accent)" : "var(--color-border-strong)" }}
                    >
                      <span style={{ ...switchThumb, transform: advanced.grayscale ? "translateX(14px)" : "translateX(0)" }} />
                    </button>
                  </div>
                  <div style={switchRow}>
                    <span style={switchLbl}>去背景（基础）</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={advanced.remove_background}
                      aria-label="去背景（基础）"
                      onClick={() => setAdvanced({ ...advanced, remove_background: !advanced.remove_background })}
                      style={{ ...switchTrack, background: advanced.remove_background ? "var(--color-accent)" : "var(--color-border-strong)" }}
                    >
                      <span style={{ ...switchThumb, transform: advanced.remove_background ? "translateX(14px)" : "translateX(0)" }} />
                    </button>
                  </div>
                  {advanced.remove_background && fmt === "Jpeg" && (
                    <div style={{ fontSize: 11, color: "var(--color-warning)", lineHeight: 1.5 }}>
                      JPEG 不支持透明背景；请改用 PNG 或 WebP 保留去背景效果。
                    </div>
                  )}
                </div>

                {/* 位置 */}
                <div style={setGroup}>
                  <div style={setTitle}>位置</div>
                  <div style={field}>
                    <label style={fieldLabel}>输出目录</label>
                    <button onClick={pickOutputDir} style={{ ...inputStyle, textAlign: "left", fontFamily: "var(--font-mono)", fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {outputDir ? `…${outputDir.slice(-28)}` : "自动：与各原图同目录"}
                    </button>
                  </div>
                  <div style={switchRow}>
                    <span style={switchLbl}>完成后自动打开目录</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoOpen}
                      aria-label="完成后自动打开目录"
                      onClick={() => {
                        const value = !autoOpen;
                        setAutoOpen(value);
                        persistAutoOpenOutput(value);
                      }}
                      style={{ ...switchTrack, background: autoOpen ? "var(--color-accent)" : "var(--color-border-strong)" }}
                    >
                      <span style={{ ...switchThumb, transform: autoOpen ? "translateX(14px)" : "translateX(0)" }} />
                    </button>
                  </div>
                </div>
              </div>
              <div style={{ flexShrink: 0, padding: "12px 16px", borderTop: "1px solid var(--color-border)", fontSize: 11, color: "var(--color-text-tertiary)", textAlign: "center" }}>
                设置自动保存到本地
              </div>
            </aside>
          </div>
        </>
      ) : (
        <DropZone onFiles={(paths) => addSources(paths, fmt)} />
      )}

      {showFailure && failedTasks.length > 0 && (
        <FailureModal
          failedTasks={failedTasks}
          onRetryAll={handleRetryAll}
          onRetryOne={handleRetryOne}
          onClose={() => setShowFailure(false)}
        />
      )}

      {showPresetModal && (
        <PresetModal
          presets={presets}
          onClose={() => setShowPresetModal(false)}
          onDelete={async (id) => { await removePreset(id); }}
        />
      )}
    </div>
  );
}

const setGroup: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 10 };
const setTitle: React.CSSProperties = { fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".06em", color: "var(--color-text-tertiary)" };
const field: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 5 };
const fieldLabel: React.CSSProperties = { fontSize: 12, fontWeight: 500, color: "var(--color-text-secondary)", display: "flex", justifyContent: "space-between", alignItems: "center" };
const fieldValue: React.CSSProperties = { fontSize: 12, color: "var(--color-text-primary)", fontWeight: 600, fontVariantNumeric: "tabular-nums" };
const inputStyle: React.CSSProperties = { padding: "7px 10px", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)", fontSize: 13, background: "var(--color-canvas)", color: "var(--color-text-primary)", width: "100%" };
const selectStyle: React.CSSProperties = { ...inputStyle, appearance: "none", cursor: "pointer" };
const segStyle: React.CSSProperties = { display: "flex", background: "var(--color-muted)", borderRadius: "var(--radius-sm)", padding: 2, gap: 2 };
const segBtn: React.CSSProperties = { flex: 1, border: "none", fontFamily: "inherit", fontSize: 12, fontWeight: 500, padding: "6px 8px", borderRadius: 5, cursor: "pointer" };
const switchRow: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between" };
const switchLbl: React.CSSProperties = { fontSize: 12, color: "var(--color-text-secondary)" };
const switchTrack: React.CSSProperties = { width: 34, height: 20, padding: 2, border: "none", borderRadius: 999, display: "flex", alignItems: "center", cursor: "pointer", transition: "background .15s" };
const switchThumb: React.CSSProperties = { display: "block", width: 16, height: 16, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 2px rgba(15, 23, 42, .25)", transition: "transform .15s" };
const ghostBtn: React.CSSProperties = { padding: "7px 12px", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border-strong)", background: "var(--color-canvas)", color: "var(--color-text-primary)", cursor: "pointer", fontSize: 13 };

export default App;
