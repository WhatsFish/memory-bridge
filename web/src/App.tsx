import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "./api";
import type { AgentInfo, MemoriesResponse, MemoryItem, TrashEntry } from "./types";
import { ToastProvider } from "./components/Toast";
import { AgentsBar } from "./components/AgentsBar";
import { EMPTY_FILTERS, Filters, Sidebar } from "./components/Sidebar";
import { MemoryList } from "./components/MemoryList";
import { DetailDrawer } from "./components/DetailDrawer";
import { MigrateWizard } from "./components/MigrateWizard";
import { TrashPanel } from "./components/TrashPanel";
import { Spinner } from "./components/ui";

function filtersToQuery(f: Filters) {
  return {
    agent: f.agent || undefined,
    kind: f.kind || undefined,
    scope: f.scope || undefined,
    type: f.type || undefined,
    project: f.project || undefined,
    imported: f.imported || undefined,
    q: f.q || undefined,
  };
}

function AppInner() {
  const [view, setView] = useState<"memories" | "trash">("memories");
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);

  // agents
  const [agents, setAgents] = useState<AgentInfo[] | null>(null);
  const [agentsError, setAgentsError] = useState<string | null>(null);

  // memories
  const [mem, setMem] = useState<MemoriesResponse | null>(null);
  const [memLoading, setMemLoading] = useState(true);
  const [memError, setMemError] = useState<string | null>(null);

  // trash
  const [trash, setTrash] = useState<TrashEntry[]>([]);
  const [trashLoading, setTrashLoading] = useState(false);
  const [trashError, setTrashError] = useState<string | null>(null);

  // selection + modals
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detailId, setDetailId] = useState<string | null>(null);
  const [migrating, setMigrating] = useState(false);

  const loadAgents = useCallback(() => {
    api
      .getAgents()
      .then((r) => {
        setAgents(r.agents);
        setAgentsError(null);
      })
      .catch((e) => setAgentsError((e as Error).message));
  }, []);

  const loadMemories = useCallback(async () => {
    setMemLoading(true);
    setMemError(null);
    try {
      const r = await api.getMemories(filtersToQuery(filters));
      setMem(r);
    } catch (e) {
      setMemError((e as Error).message);
    } finally {
      setMemLoading(false);
    }
  }, [filters]);

  const loadTrash = useCallback(async () => {
    setTrashLoading(true);
    setTrashError(null);
    try {
      const r = await api.getTrash();
      setTrash(r.entries);
    } catch (e) {
      setTrashError((e as Error).message);
    } finally {
      setTrashLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAgents();
    loadTrash();
  }, [loadAgents, loadTrash]);

  useEffect(() => {
    loadMemories();
  }, [loadMemories]);

  const items = mem?.items ?? [];

  // derive projects + types from a separately-loaded unfiltered list would be
  // ideal; we derive from currently-loaded items (kept fresh on every fetch).
  const [allItems, setAllItems] = useState<MemoryItem[]>([]);
  const loadAllForFacets = useCallback(async () => {
    try {
      const r = await api.getMemories({});
      setAllItems(r.items);
      // Prune selection to ids that still exist, so the count + Migrate gating never
      // lie about items that were deleted/migrated away. Only when we have a reliable
      // full list — on a failed (best-effort) fetch we keep the selection as-is.
      const live = new Set(r.items.map((i) => i.id));
      setSelected((prev) => {
        const next = new Set([...prev].filter((id) => live.has(id)));
        return next.size === prev.size ? prev : next;
      });
    } catch {
      /* facets are best-effort; keep selection and existing facets */
    }
  }, []);
  useEffect(() => {
    loadAllForFacets();
  }, [loadAllForFacets]);

  const projects = useMemo(() => {
    const set = new Set<string>();
    for (const it of allItems) if (it.project) set.add(it.project);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [allItems]);

  const types = useMemo(() => {
    const set = new Set<string>();
    for (const it of allItems) if (it.type) set.add(it.type);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [allItems]);

  // Resolve selected items from BOTH the full list and the current view, so a
  // selection is migratable even if the best-effort full-list fetch failed.
  const itemsById = useMemo(() => {
    const m = new Map<string, MemoryItem>();
    for (const it of allItems) m.set(it.id, it);
    for (const it of items) m.set(it.id, it);
    return m;
  }, [allItems, items]);

  const selectedItems = useMemo(
    () => [...selected].map((id) => itemsById.get(id)).filter((x): x is MemoryItem => Boolean(x)),
    [itemsById, selected],
  );

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelected((prev) => {
      const allHere = items.length > 0 && items.every((i) => prev.has(i.id));
      const next = new Set(prev);
      if (allHere) {
        for (const i of items) next.delete(i.id);
      } else {
        for (const i of items) next.add(i.id);
      }
      return next;
    });
  }, [items]);

  const refreshAfterMutation = useCallback(() => {
    loadMemories();
    loadAllForFacets();
    loadAgents();
    loadTrash();
  }, [loadMemories, loadAllForFacets, loadAgents, loadTrash]);

  const openMigrate = () => {
    if (selected.size === 0) return;
    setMigrating(true);
  };

  // If the migration modal is open but the selection emptied out (e.g. an item
  // was deleted underneath it), close it cleanly. Done in an effect so we never
  // trigger state updates during render.
  useEffect(() => {
    if (migrating && selectedItems.length === 0) {
      setMigrating(false);
    }
  }, [migrating, selectedItems.length]);

  return (
    <div className="flex h-full flex-col">
      {agents ? (
        <AgentsBar agents={agents} />
      ) : agentsError ? (
        <div className="border-b border-red-200 bg-red-50 px-5 py-2 text-sm text-red-700">
          Couldn’t load agents: {agentsError}{" "}
          <button onClick={loadAgents} className="underline">
            retry
          </button>
        </div>
      ) : (
        <div className="border-b border-slate-200 bg-white px-5 py-3">
          <Spinner label="Loading agents…" />
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        <Sidebar
          view={view}
          onViewChange={setView}
          filters={filters}
          onFiltersChange={setFilters}
          projects={projects}
          types={types}
          selectedCount={selected.size}
          onMigrate={openMigrate}
          onClearSelection={() => setSelected(new Set())}
          trashCount={trash.filter((t) => t.reason === "delete").length}
          resultTotal={mem?.total ?? 0}
          grandTotal={mem?.grandTotal ?? 0}
        />

        <main className="flex min-w-0 flex-1 flex-col bg-slate-50">
          {view === "memories" ? (
            <MemoryList
              items={items}
              loading={memLoading}
              error={memError}
              selectedIds={selected}
              onToggleSelect={toggleSelect}
              onToggleSelectAll={toggleSelectAll}
              onOpen={setDetailId}
              onRetry={loadMemories}
            />
          ) : (
            <TrashPanel
              entries={trash}
              loading={trashLoading}
              error={trashError}
              onChanged={refreshAfterMutation}
              onRetry={loadTrash}
            />
          )}
        </main>
      </div>

      {detailId ? (
        <DetailDrawer
          id={detailId}
          onClose={() => setDetailId(null)}
          onChanged={refreshAfterMutation}
        />
      ) : null}

      {migrating && selectedItems.length > 0 ? (
        <MigrateWizard
          items={selectedItems}
          onClose={() => setMigrating(false)}
          onApplied={() => {
            setSelected(new Set());
            refreshAfterMutation();
          }}
        />
      ) : null}
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}
