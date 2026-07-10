import { List, type RowComponentProps } from "react-window";
import type { ImageTask } from "../lib/types";
import { FileRow } from "./FileRow";

interface RowData {
  tasks: ImageTask[];
  onRetry?: (id: string) => void;
  onRemove?: (id: string) => void;
  onOpenOutput?: (path: string) => void;
}

function Row({ index, style, tasks, onRetry, onRemove, onOpenOutput }: RowComponentProps<RowData>) {
  const task = tasks[index];
  return (
    <div style={style}>
      <FileRow task={task} onRetry={onRetry} onRemove={onRemove} onOpenOutput={onOpenOutput} />
    </div>
  );
}

/**
 * 虚拟列表渲染任务行（react-window v2 List）。
 * 数百项时仅渲染可见行，保证滚动流畅（F-003 性能约束）。
 * 行高固定 56px 以稳定滚动定位。
 */
export function FileList({
  tasks,
  onRetry,
  onRemove,
  onOpenOutput,
  height = 400,
}: {
  tasks: ImageTask[];
  onRetry?: (id: string) => void;
  onRemove?: (id: string) => void;
  onOpenOutput?: (path: string) => void;
  height?: number;
}) {
  return (
    <List
      rowComponent={Row}
      rowCount={tasks.length}
      rowHeight={56}
      rowProps={{ tasks, onRetry, onRemove, onOpenOutput }}
      defaultHeight={height}
      style={{ width: "100%", height }}
    />
  );
}
