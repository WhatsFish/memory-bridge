import type { MemoryItem } from "../types";
import { MemoryCard } from "./MemoryCard";
import { Spinner } from "./ui";

export function MemoryList({
  items,
  loading,
  error,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  onOpen,
  onRetry,
}: {
  items: MemoryItem[];
  loading: boolean;
  error: string | null;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onOpen: (id: string) => void;
  onRetry: () => void;
}) {
  const allSelected =
    items.length > 0 && items.every((i) => selectedIds.has(i.id));
  const someSelected = items.some((i) => selectedIds.has(i.id));

  if (error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
        <div className="text-4xl">⚠️</div>
        <div className="text-sm font-medium text-slate-700">
          Couldn’t load memories
        </div>
        <div className="max-w-md text-xs text-slate-500">{error}</div>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={allSelected}
            ref={(el) => {
              if (el) el.indeterminate = !allSelected && someSelected;
            }}
            onChange={onToggleSelectAll}
            disabled={items.length === 0}
            className="h-4 w-4 rounded border-slate-300 accent-slate-800"
          />
          Select all (filtered)
        </label>
        <div className="flex items-center gap-3 text-xs text-slate-400">
          {loading ? <Spinner /> : <span>{items.length} shown</span>}
        </div>
      </div>

      <div className="scroll-thin flex-1 overflow-y-auto p-4">
        {items.length === 0 && !loading ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-slate-400">
            <div className="text-4xl">🗂️</div>
            <div className="text-sm font-medium text-slate-500">
              No memories match these filters
            </div>
            <div className="text-xs">
              Try clearing search or the agent/kind filters.
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
            {items.map((item) => (
              <MemoryCard
                key={item.id}
                item={item}
                selected={selectedIds.has(item.id)}
                onToggleSelect={onToggleSelect}
                onOpen={onOpen}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
