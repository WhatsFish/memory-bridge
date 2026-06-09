import { useState } from "react";
import { api } from "../api";
import type { TrashEntry } from "../types";
import { useToast } from "./Toast";
import { agentShortLabel, relativeTime } from "../util";
import { AgentBadge, Button, Spinner } from "./ui";

export function TrashPanel({
  entries,
  loading,
  error,
  onChanged,
  onRetry,
}: {
  entries: TrashEntry[];
  loading: boolean;
  error: string | null;
  onChanged: () => void;
  onRetry: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const restore = async (entry: TrashEntry) => {
    setBusy(entry.id);
    try {
      const r = await api.restoreTrash(entry.id);
      if (r.ok) toast.success("Restored", r.message);
      else toast.error("Couldn’t restore", r.message);
      onChanged();
    } catch (e) {
      toast.error("Restore failed", (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const purge = async (entry: TrashEntry) => {
    setBusy(entry.id);
    try {
      const r = await api.purgeTrash(entry.id);
      if (r.ok) toast.success("Purged", r.message);
      else toast.error("Couldn’t purge", r.message);
      onChanged();
    } catch (e) {
      toast.error("Purge failed", (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
        <div className="text-4xl">⚠️</div>
        <div className="text-sm font-medium text-slate-700">
          Couldn’t load trash
        </div>
        <div className="max-w-md text-xs text-slate-500">{error}</div>
        <Button onClick={onRetry}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
        <div className="text-sm font-semibold text-slate-700">Trash</div>
        <div className="text-xs text-slate-400">
          {loading ? <Spinner /> : `${entries.length} entr${entries.length === 1 ? "y" : "ies"}`}
        </div>
      </div>
      <div className="scroll-thin flex-1 overflow-y-auto p-4">
        {entries.length === 0 && !loading ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-slate-400">
            <div className="text-4xl">🗑️</div>
            <div className="text-sm font-medium text-slate-500">
              Trash is empty
            </div>
            <div className="text-xs">
              Deleted memories and pre-write backups will appear here.
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {entries.map((e) => {
              const isDelete = e.reason === "delete";
              return (
                <div
                  key={e.id}
                  className="rounded-lg border border-slate-200 bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        {e.agent ? (
                          <AgentBadge agent={e.agent} />
                        ) : null}
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${
                            isDelete
                              ? "border-red-200 bg-red-50 text-red-700"
                              : "border-slate-200 bg-slate-50 text-slate-600"
                          }`}
                        >
                          {isDelete ? "deleted" : "pre-write backup"}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {relativeTime(e.deletedAt)}
                        </span>
                      </div>
                      <div className="truncate text-sm font-medium text-slate-800">
                        {e.title || "(untitled)"}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                        {e.originalPath}
                      </div>
                      {e.agent ? (
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {agentShortLabel(e.agent)}
                        </div>
                      ) : null}
                    </div>
                    {isDelete ? (
                      <div className="flex flex-none gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => restore(e)}
                          disabled={busy === e.id}
                        >
                          Restore
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => purge(e)}
                          disabled={busy === e.id}
                        >
                          Purge
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-none gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => purge(e)}
                          disabled={busy === e.id}
                        >
                          Purge backup
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
