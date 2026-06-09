import type { MemoryItem } from "../types";
import { agentShortLabel, relativeTime } from "../util";
import { AgentBadge, Chip } from "./ui";

function snippet(item: MemoryItem): string {
  if (item.description) return item.description;
  const text = item.body.replace(/^#+\s.*$/gm, "").replace(/\s+/g, " ").trim();
  return text.slice(0, 160);
}

export function MemoryCard({
  item,
  selected,
  onToggleSelect,
  onOpen,
}: {
  item: MemoryItem;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  return (
    <div
      className={`group relative rounded-lg border bg-white p-3 transition-colors hover:border-slate-300 hover:shadow-sm ${
        selected ? "border-slate-800 ring-1 ring-slate-800" : "border-slate-200"
      }`}
    >
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggleSelect(item.id)}
          aria-label={`Select ${item.title}`}
          className="mt-1 h-4 w-4 flex-none cursor-pointer rounded border-slate-300 accent-slate-800"
        />
        <button
          type="button"
          onClick={() => onOpen(item.id)}
          className="min-w-0 flex-1 text-left"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <AgentBadge agent={item.agent} />
            <Chip tone={item.kind === "fact" ? "fact" : "instruction"}>
              {item.kind}
            </Chip>
            {item.type ? <Chip tone="type">{item.type}</Chip> : null}
            <Chip>{item.scope}</Chip>
            {item.imported ? (
              <Chip
                tone="imported"
                title={`imported from ${agentShortLabel(item.imported.fromAgent)} on ${new Date(item.imported.importedAt).toLocaleString()}`}
              >
                ⤵ imported
              </Chip>
            ) : null}
          </div>
          <div className="mt-1.5 truncate text-sm font-semibold text-slate-800">
            {item.title || "(untitled)"}
          </div>
          {item.project ? (
            <div className="mt-0.5 truncate text-xs text-slate-500">
              📁 {item.project}
            </div>
          ) : null}
          <p className="mt-1 line-clamp-2 text-xs leading-snug text-slate-500">
            {snippet(item)}
          </p>
          <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
            <span>{relativeTime(item.mtimeMs)}</span>
            <span>·</span>
            <span>{item.format}</span>
            {!item.deletable ? (
              <>
                <span>·</span>
                <span className="text-amber-600">file</span>
              </>
            ) : null}
          </div>
        </button>
      </div>
    </div>
  );
}
