import { create } from "zustand";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { cancelBatch, convertBatch } from "../lib/ipc";
import { guessFormat, type ConversionConfig, type ImageTask, type TaskProgress } from "../lib/types";

interface TaskState {
  tasks: ImageTask[];
  isConverting: boolean;
  /** 添加文件源，生成 Pending 任务。 */
  addSources: (sources: string[], targetFormat: ImageTask["target_format"]) => void;
  /** 启动整批转换（处理所有 Pending 任务）。 */
  startConvert: (config: ConversionConfig) => Promise<void>;
  /** 重新转换所有项：把 Completed/Failed/Skipped 重置为 Pending 后转换。
   *  用于改了质量/格式后对已转换项重新转换。复用原 id。 */
  reconvertAll: (config: ConversionConfig) => Promise<void>;
  /** 仅重试失败项（复用原 id，状态回 Pending）。 */
  retryFailed: (config: ConversionConfig) => Promise<void>;
  cancelConvert: () => Promise<void>;
  removeTask: (id: string) => void;
  clear: () => void;
  /** 应用一条进度事件（由事件监听器调用）。 */
  applyProgress: (p: TaskProgress) => void;
}

export const useTaskStore = create<TaskState>((set, get) => ({
  tasks: [],
  isConverting: false,

  addSources: (sources, targetFormat) =>
    set((state) => {
      const existing = new Set(state.tasks.map((t) => t.source_path));
      const newTasks: ImageTask[] = sources
        .filter((s) => !existing.has(s))
        .map((s) => ({
          id: crypto.randomUUID(),
          source_path: s,
          source_format: guessFormat(s),
          target_format: targetFormat,
          status: "Pending" as const,
          error: null,
          output_path: null,
          size_before: 0,
          size_after: null,
          started_at: null,
          completed_at: null,
        }));
      return { tasks: [...state.tasks, ...newTasks] };
    }),

  startConvert: async (config) => {
    const pending = get().tasks.filter((t) => t.status === "Pending");
    if (pending.length === 0) return;
    set({ isConverting: true });
    try {
      await convertBatch(
        pending.map((t) => ({ id: t.id, source_path: t.source_path })),
        config,
      );
    } finally {
      set({ isConverting: false });
    }
  },

  retryFailed: async (config) => {
    const failed = get().tasks.filter((t) => t.status === "Failed");
    if (failed.length === 0) return;
    // 复用原 id，状态回 Pending
    set((state) => ({
      isConverting: true,
      tasks: state.tasks.map((t) =>
        t.status === "Failed"
          ? { ...t, status: "Pending", error: null, output_path: null, size_after: null }
          : t,
      ),
    }));
    try {
      await convertBatch(
        failed.map((t) => ({ id: t.id, source_path: t.source_path })),
        config,
      );
    } finally {
      set({ isConverting: false });
    }
  },

  cancelConvert: async () => {
    if (get().isConverting) await cancelBatch();
  },

  reconvertAll: async (config) => {
    const all = get().tasks;
    if (all.length === 0) return;
    // 所有项重置为 Pending（含已完成/失败/跳过），复用原 id，清空旧结果
    set((state) => ({
      isConverting: true,
      tasks: state.tasks.map((t) => ({
        ...t,
        status: "Pending" as const,
        error: null,
        output_path: null,
        size_after: null,
        completed_at: null,
      })),
    }));
    try {
      await convertBatch(
        all.map((t) => ({ id: t.id, source_path: t.source_path })),
        config,
      );
    } finally {
      set({ isConverting: false });
    }
  },

  removeTask: (id) => set((state) => ({ tasks: state.tasks.filter((t) => t.id !== id) })),

  clear: () => set({ tasks: [] }),

  applyProgress: (p) =>
    set((state) => ({
      tasks: state.tasks.map((t) =>
        t.id === p.id
          ? {
              ...t,
              status: p.status,
              output_path: p.output_path,
              size_before: p.size_before || t.size_before,
              size_after: p.size_after,
              error: p.error,
              completed_at: ["Completed", "Failed", "Skipped", "Cancelled"].includes(p.status)
                ? new Date().toISOString()
                : t.completed_at,
            }
          : t,
      ),
    })),
}));

/** 订阅 task://progress 事件，返回取消监听函数。应在 App 挂载时调用一次。 */
export async function setupTaskListener(): Promise<UnlistenFn> {
  return listen<TaskProgress>("task://progress", (event) => {
    useTaskStore.getState().applyProgress(event.payload);
  });
}
