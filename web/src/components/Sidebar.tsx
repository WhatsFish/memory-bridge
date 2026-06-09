import { useEffect, useState } from "react";
import type { AgentId, MemoryKind, Scope } from "../types";
import { Button } from "./ui";

export interface Filters {
  agent: AgentId | "";
  kind: MemoryKind | "";
  scope: Scope | "";
  type: string;
  project: string;
  imported: "true" | "false" | "";
  q: string;
}

export const EMPTY_FILTERS: Filters = {
  agent: "",
  kind: "",
  scope: "",
  type: "",
  project: "",
  imported: "",
  q: "",
};

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {title}
      </div>
      {children}
    </div>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value || "__all"}
            type="button"
            onClick={() => onChange(o.value)}
            className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
              active
                ? "border-slate-800 bg-slate-800 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Sidebar({
  view,
  onViewChange,
  filters,
  onFiltersChange,
  projects,
  types,
  selectedCount,
  onMigrate,
  onClearSelection,
  trashCount,
  resultTotal,
  grandTotal,
}: {
  view: "memories" | "trash";
  onViewChange: (v: "memories" | "trash") => void;
  filters: Filters;
  onFiltersChange: (f: Filters) => void;
  projects: string[];
  types: string[];
  selectedCount: number;
  onMigrate: () => void;
  onClearSelection: () => void;
  trashCount: number;
  resultTotal: number;
  grandTotal: number;
}) {
  const [searchDraft, setSearchDraft] = useState(filters.q);

  // keep draft in sync if filters reset externally
  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  // debounce search -> filters.q
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (searchDraft !== filters.q) {
        onFiltersChange({ ...filters, q: searchDraft });
      }
    }, 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  const patch = (p: Partial<Filters>) => onFiltersChange({ ...filters, ...p });

  return (
    <aside className="flex w-64 flex-none flex-col border-r border-slate-200 bg-white">
      <div className="flex gap-1 border-b border-slate-200 p-2">
        <button
          type="button"
          onClick={() => onViewChange("memories")}
          className={`flex-1 rounded-md px-2 py-1.5 text-sm font-medium ${
            view === "memories"
              ? "bg-slate-800 text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          Memories
        </button>
        <button
          type="button"
          onClick={() => onViewChange("trash")}
          className={`flex-1 rounded-md px-2 py-1.5 text-sm font-medium ${
            view === "trash"
              ? "bg-slate-800 text-white"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          Trash
          {trashCount > 0 ? (
            <span className="ml-1 rounded-full bg-slate-200 px-1.5 text-[11px] text-slate-700">
              {trashCount}
            </span>
          ) : null}
        </button>
      </div>

      {view === "memories" ? (
        <div className="scroll-thin flex-1 space-y-4 overflow-y-auto p-3">
          <Section title="Search">
            <input
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder="Full-text search…"
              aria-label="Search memories"
              className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-slate-500 focus:ring-1 focus:ring-slate-400"
            />
          </Section>

          <Section title="Agent">
            <Segmented
              value={filters.agent}
              onChange={(v) => patch({ agent: v })}
              options={[
                { value: "", label: "All" },
                { value: "claude-code", label: "Claude" },
                { value: "copilot-cli", label: "Copilot" },
              ]}
            />
          </Section>

          <Section title="Kind">
            <Segmented
              value={filters.kind}
              onChange={(v) => patch({ kind: v })}
              options={[
                { value: "", label: "All" },
                { value: "fact", label: "Fact" },
                { value: "instruction", label: "Instruction" },
              ]}
            />
          </Section>

          <Section title="Scope">
            <Segmented
              value={filters.scope}
              onChange={(v) => patch({ scope: v })}
              options={[
                { value: "", label: "All" },
                { value: "user", label: "User" },
                { value: "project", label: "Project" },
              ]}
            />
          </Section>

          <Section title="Type">
            <select
              value={filters.type}
              onChange={(e) => patch({ type: e.target.value })}
              aria-label="Filter by type"
              className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-slate-500"
            >
              <option value="">All types</option>
              {["user", "feedback", "project", "reference"].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
              {types
                .filter(
                  (t) =>
                    !["user", "feedback", "project", "reference"].includes(t),
                )
                .map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
            </select>
          </Section>

          <Section title="Project">
            <select
              value={filters.project}
              onChange={(e) => patch({ project: e.target.value })}
              aria-label="Filter by project"
              className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-slate-500"
            >
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </Section>

          <Section title="Imported">
            <Segmented
              value={filters.imported}
              onChange={(v) => patch({ imported: v })}
              options={[
                { value: "", label: "All" },
                { value: "true", label: "Imported" },
                { value: "false", label: "Native" },
              ]}
            />
          </Section>

          <button
            type="button"
            onClick={() => onFiltersChange(EMPTY_FILTERS)}
            className="text-xs font-medium text-slate-400 underline hover:text-slate-600"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="flex-1 p-3 text-xs text-slate-500">
          Soft-deleted memories and pre-write backups. Restore puts a memory
          back; purge removes the backup file permanently.
        </div>
      )}

      {view === "memories" ? (
        <div className="border-t border-slate-200 p-3">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing <b className="text-slate-700">{resultTotal}</b> of{" "}
              {grandTotal}
            </span>
            <span>
              Selected:{" "}
              <b className="text-slate-700">{selectedCount}</b>
            </span>
          </div>
          <Button
            variant="primary"
            className="w-full"
            disabled={selectedCount === 0}
            onClick={onMigrate}
          >
            Migrate selected →
          </Button>
          {selectedCount > 0 ? (
            <button
              type="button"
              onClick={onClearSelection}
              className="mt-1.5 w-full text-center text-xs text-slate-400 underline hover:text-slate-600"
            >
              Clear selection
            </button>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
