import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

// mock @tauri-apps/plugin-dialog 的 open，jsdom 环境下无 Tauri 运行时
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
}));

// mock ipc 的 scanImages（DropZone 导入文件夹按钮用到）
vi.mock("../lib/ipc", () => ({
  scanImages: vi.fn().mockResolvedValue([]),
  expandImageSources: vi.fn().mockResolvedValue(["/fake/a.png"]),
  convertBatch: vi.fn(),
  convertOne: vi.fn(),
}));

import { DropZone } from "../components/DropZone";

describe("DropZone", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("渲染拖拽引导文案", () => {
    render(<DropZone onFiles={() => {}} />);
    expect(screen.getByText(/将图片拖到这里/)).toBeInTheDocument();
  });

  it("显示支持的格式说明", () => {
    render(<DropZone onFiles={() => {}} />);
    expect(screen.getByText(/PNG/)).toBeInTheDocument();
  });

  it("拖入文件时展开来源并传入图片路径", async () => {
    const onFiles = vi.fn();
    render(<DropZone onFiles={onFiles} />);

    const zone = screen.getByText(/将图片拖到这里/).closest(".dropzone")!;
    // 模拟 dataTransfer.files（Tauri 拖拽会填充 path/name）
    const fakeFile = { path: "/fake/a.png", name: "a.png" } as unknown as File;
    fireEvent.drop(zone, {
      dataTransfer: { files: [fakeFile] },
    });

    await vi.waitFor(() => expect(onFiles).toHaveBeenCalledWith(["/fake/a.png"]));
  });

  it("拖入无 path 的文件不调用 onFiles", () => {
    const onFiles = vi.fn();
    render(<DropZone onFiles={onFiles} />);

    const zone = screen.getByText(/将图片拖到这里/).closest(".dropzone")!;
    const fakeFile = { name: "a.png" } as unknown as File; // 无 path
    fireEvent.drop(zone, {
      dataTransfer: { files: [fakeFile] },
    });

    expect(onFiles).not.toHaveBeenCalled();
  });

  it("dragover 时切换为高亮态", () => {
    render(<DropZone onFiles={() => {}} />);
    const box = screen.getByText(/将图片拖到这里/).closest(".dz-box")!;
    fireEvent.dragOver(box, { dataTransfer: {} });
    expect(box.className).toContain("over");
    fireEvent.dragLeave(box);
    expect(box.className).not.toContain("over");
  });
});
