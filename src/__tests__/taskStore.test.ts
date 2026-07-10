import { describe, it, expect, vi, beforeEach } from "vitest";

// mock Tauri 事件与 IPC（store 顶层导入）
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(vi.fn()),
}));
vi.mock("../lib/ipc", () => ({
  convertBatch: vi.fn().mockResolvedValue(undefined),
  cancelBatch: vi.fn().mockResolvedValue(undefined),
  scanImages: vi.fn().mockResolvedValue([]),
  convertOne: vi.fn(),
}));

import { useTaskStore } from "../store/taskStore";

describe("taskStore", () => {
  beforeEach(() => {
    useTaskStore.setState({ tasks: [], isConverting: false });
  });

  it("addSources 创建 Pending 任务并去重", () => {
    const { addSources } = useTaskStore.getState();
    addSources(["/a.png", "/b.jpg"], "Jpeg");
    addSources(["/b.jpg", "/c.webp"], "Jpeg"); // /b.jpg 已存在，应跳过；/c.webp 新增

    const { tasks } = useTaskStore.getState();
    expect(tasks).toHaveLength(3);
    expect(tasks.map((t) => t.source_path)).toEqual(["/a.png", "/b.jpg", "/c.webp"]);
    expect(tasks.every((t) => t.status === "Pending")).toBe(true);
    expect(tasks[0].target_format).toBe("Jpeg");
    expect(tasks[0].id).toBeTruthy();
  });

  it("applyProgress 按 id 更新任务状态", () => {
    useTaskStore.getState().addSources(["/a.png"], "WebP");
    const id = useTaskStore.getState().tasks[0].id;

    useTaskStore.getState().applyProgress({
      id,
      status: "Processing",
      output_path: null,
      size_before: 1024,
      size_after: null,
      error: null,
    });
    expect(useTaskStore.getState().tasks[0].status).toBe("Processing");
    expect(useTaskStore.getState().tasks[0].size_before).toBe(1024);

    useTaskStore.getState().applyProgress({
      id,
      status: "Completed",
      output_path: "/out/a.webp",
      size_before: 1024,
      size_after: 512,
      error: null,
    });
    const t = useTaskStore.getState().tasks[0];
    expect(t.status).toBe("Completed");
    expect(t.output_path).toBe("/out/a.webp");
    expect(t.size_after).toBe(512);
    expect(t.completed_at).toBeTruthy();
  });

  it("clear 清空任务", () => {
    useTaskStore.getState().addSources(["/a.png"], "Jpeg");
    useTaskStore.getState().clear();
    expect(useTaskStore.getState().tasks).toHaveLength(0);
  });

  it("reconvertAll 把已完成项重置为 Pending 并复用原 id", () => {
    useTaskStore.getState().addSources(["/a.png", "/b.png"], "Jpeg");
    const ids = useTaskStore.getState().tasks.map((t) => t.id);

    // 模拟 a 已完成、b 失败
    useTaskStore.getState().applyProgress({
      id: ids[0], status: "Completed", output_path: "/out/a.jpg",
      size_before: 100, size_after: 50, error: null,
    });
    useTaskStore.getState().applyProgress({
      id: ids[1], status: "Failed", output_path: null,
      size_before: 100, size_after: null, error: { kind: "DecodeError", message: "x" },
    });

    // reconvertAll 应把两者都回 Pending，id 不变
    useTaskStore.getState().reconvertAll({
      target_format: "WebP", resize: { type: "None" }, quality: 80,
      output_dir: "/out", overwrite: "Rename",
    });

    const tasks = useTaskStore.getState().tasks;
    expect(tasks.every((t) => t.status === "Pending")).toBe(true);
    expect(tasks.map((t) => t.id)).toEqual(ids);
    expect(tasks.every((t) => t.output_path === null && t.size_after === null && t.error === null)).toBe(true);
  });
});
