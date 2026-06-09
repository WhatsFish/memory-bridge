import { useState } from "react";
import type { AgentInfo } from "../types";
import { agentDotClass } from "../util";

function NoteCard({
  note,
  onDismiss,
}: {
  note: { level: "info" | "warning"; title: string; body: string; url?: string };
  onDismiss: () => void;
}) {
  const tone =
    note.level === "warning"
      ? "border-amber-200 bg-amber-50 text-amber-900"
      : "border-sky-200 bg-sky-50 text-sky-900";
  const icon = note.level === "warning" ? "⚠" : "ℹ";
  return (
    <div className={`flex items-start gap-2 rounded-lg border px-3 py-2 ${tone}`}>
      <span className="mt-0.5 text-sm" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold">{note.title}</div>
        <div className="mt-0.5 text-xs leading-snug opacity-90">{note.body}</div>
        {note.url ? (
          <a
            href={note.url}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-block text-xs font-medium underline"
          >
            Learn more →
          </a>
        ) : null}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss note"
        className="flex-none rounded p-0.5 text-current/60 hover:bg-black/5"
      >
        ✕
      </button>
    </div>
  );
}

export function AgentsBar({ agents }: { agents: AgentInfo[] }) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  const notes = agents.flatMap((a) =>
    a.notes.map((n, i) => ({ key: `${a.id}:${i}`, agent: a, note: n })),
  );
  const visibleNotes = notes.filter((n) => !dismissed.has(n.key));

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-3">
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold tracking-tight text-slate-900">
            memory<span className="text-claude">·</span>bridge
          </span>
          <span className="hidden text-xs text-slate-400 sm:inline">
            browse · prune · transplant agent memory
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          {agents.map((a) => (
            <div key={a.id} className="flex items-center gap-2.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${a.installed ? agentDotClass(a.id) : "bg-slate-300"}`}
                title={a.installed ? "installed" : "not detected"}
              />
              <div className="leading-tight">
                <div className="text-sm font-semibold text-slate-800">
                  {a.label}
                  {!a.installed ? (
                    <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                      (not detected)
                    </span>
                  ) : null}
                </div>
                <div className="text-xs text-slate-500">
                  {a.counts.fact} facts · {a.counts.instruction} docs
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
      {visibleNotes.length > 0 ? (
        <div className="flex flex-col gap-2 px-5 pb-3">
          {visibleNotes.map((n) => (
            <NoteCard
              key={n.key}
              note={n.note}
              onDismiss={() =>
                setDismissed((s) => new Set(s).add(n.key))
              }
            />
          ))}
        </div>
      ) : null}
    </header>
  );
}
