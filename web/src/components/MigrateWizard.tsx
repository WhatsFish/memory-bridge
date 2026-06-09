import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type {
  ImportTarget,
  MemoryItem,
  MigrationPlan,
  MigrationPlanEntry,
} from "../types";
import { useToast } from "./Toast";
import { agentShortLabel } from "../util";
import { AgentBadge, Button, Modal, Spinner } from "./ui";
import { DiffView } from "./DiffView";

const ACTION_LABEL: Record<string, string> = {
  "create-fact": "create fact",
  "create-file": "create file",
  "append-block": "append block",
  "update-block": "update block",
  skip: "skip",
};

function StatusDot({ status }: { status: MigrationPlanEntry["status"] }) {
  const cls =
    status === "ok"
      ? "bg-emerald-500"
      : status === "warning"
        ? "bg-amber-500"
        : "bg-red-500";
  return <span className={`h-2 w-2 flex-none rounded-full ${cls}`} />;
}

export function MigrateWizard({
  items,
  onClose,
  onApplied,
}: {
  items: MemoryItem[];
  onClose: () => void;
  onApplied: () => void;
}) {
  const toast = useToast();
  const itemIds = useMemo(() => items.map((i) => i.id), [items]);

  const [targets, setTargets] = useState<ImportTarget[] | null>(null);
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [targetId, setTargetId] = useState("");
  const [plan, setPlan] = useState<MigrationPlan | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .getTargets()
      .then((r) => {
        if (!alive) return;
        setTargets(r.targets);
        if (r.targets[0]) setTargetId(r.targets[0].id);
      })
      .catch((e) => {
        if (alive) setTargetsError((e as Error).message);
      });
    return () => {
      alive = false;
    };
  }, []);

  // reset preview when target changes
  useEffect(() => {
    setPlan(null);
    setPreviewError(null);
  }, [targetId]);

  const grouped = useMemo(() => {
    const map = new Map<string, ImportTarget[]>();
    for (const t of targets ?? []) {
      const arr = map.get(t.agent) ?? [];
      arr.push(t);
      map.set(t.agent, arr);
    }
    return [...map.entries()];
  }, [targets]);

  const runPreview = async () => {
    if (!targetId) return;
    setPreviewing(true);
    setPreviewError(null);
    setPlan(null);
    try {
      const r = await api.migratePreview(itemIds, targetId);
      setPlan(r.plan);
    } catch (e) {
      setPreviewError((e as Error).message);
    } finally {
      setPreviewing(false);
    }
  };

  const apply = async () => {
    if (!targetId) return;
    setApplying(true);
    try {
      const r = await api.migrateApply(itemIds, targetId);
      const result = r.result;
      if (result.error) {
        toast.error("Migration failed", result.error);
      } else if (result.applied) {
        const n = result.changelog.length;
        toast.success(
          `Migrated ${n} change${n === 1 ? "" : "s"}`,
          result.backups.length
            ? `${result.backups.length} backup${result.backups.length === 1 ? "" : "s"} written`
            : undefined,
        );
        onApplied();
        onClose();
        return;
      } else {
        toast.info("Nothing to apply", "No changes were written.");
      }
    } catch (e) {
      toast.error("Migration failed", (e as Error).message);
    } finally {
      setApplying(false);
    }
  };

  const blockingError = plan?.entries.some((e) => e.status === "error");

  return (
    <Modal open onClose={onClose} labelledBy="migrate-title" size="xl">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
        <h2 id="migrate-title" className="text-base font-semibold text-slate-900">
          Migrate {items.length} memor{items.length === 1 ? "y" : "ies"}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close migration wizard"
          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          ✕
        </button>
      </div>

      <div className="scroll-thin flex-1 space-y-5 overflow-y-auto px-5 py-4">
        {/* Selected items */}
        <section>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
            Selected memories
          </div>
          <div className="scroll-thin max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
            {items.map((it) => (
              <div
                key={it.id}
                className="flex items-center gap-2 text-sm text-slate-700"
              >
                <AgentBadge agent={it.agent} withDot={false} />
                <span className="truncate">{it.title || "(untitled)"}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Target selection */}
        <section>
          <label
            htmlFor="migrate-target"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400"
          >
            Destination
          </label>
          {targetsError ? (
            <div className="text-sm text-red-600">{targetsError}</div>
          ) : !targets ? (
            <Spinner label="Loading targets…" />
          ) : targets.length === 0 ? (
            <div className="text-sm text-slate-500">
              No import targets available.
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <select
                id="migrate-target"
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="min-w-[18rem] rounded-md border border-slate-300 px-2.5 py-1.5 text-sm outline-none focus:border-slate-500"
              >
                {grouped.map(([agent, ts]) => (
                  <optgroup
                    key={agent}
                    label={agentShortLabel(agent as ImportTarget["agent"])}
                  >
                    {ts.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                        {t.exists ? "" : " (new)"}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <Button
                variant="secondary"
                onClick={runPreview}
                disabled={previewing || !targetId}
              >
                {previewing ? "Previewing…" : "Preview"}
              </Button>
            </div>
          )}
        </section>

        {/* Preview results */}
        {previewError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {previewError}
          </div>
        ) : null}

        {previewing ? (
          <div className="flex justify-center py-8">
            <Spinner label="Computing migration plan…" />
          </div>
        ) : null}

        {plan ? (
          <>
            {plan.warnings.length ? (
              <section className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <div className="mb-1 text-xs font-semibold text-amber-800">
                  Warnings
                </div>
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-amber-800">
                  {plan.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                Plan → {plan.target.label}
              </div>
              <div className="overflow-hidden rounded-lg border border-slate-200">
                {plan.entries.map((e, i) => (
                  <div
                    key={e.itemId + i}
                    className="flex items-start gap-2.5 border-b border-slate-100 px-3 py-2 last:border-b-0"
                  >
                    <StatusDot status={e.status} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="truncate font-medium text-slate-700">
                          {e.itemTitle}
                        </span>
                        <span className="flex-none rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                          {ACTION_LABEL[e.action] ?? e.action}
                        </span>
                      </div>
                      {e.message ? (
                        <div
                          className={`mt-0.5 text-xs ${e.status === "error" ? "text-red-600" : e.status === "warning" ? "text-amber-700" : "text-slate-500"}`}
                        >
                          {e.message}
                        </div>
                      ) : null}
                      <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                        {e.targetPath}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {plan.diffs.length ? (
              <section className="space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Changes ({plan.diffs.length} file
                  {plan.diffs.length === 1 ? "" : "s"})
                </div>
                {plan.diffs.map((d, i) => (
                  <DiffView key={d.path + i} hunk={d} />
                ))}
              </section>
            ) : (
              <div className="text-sm text-slate-500">
                No file changes in this plan.
              </div>
            )}
          </>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
        <div className="text-xs text-slate-400">
          {plan
            ? blockingError
              ? "Resolve errors above before applying."
              : "Review the diff, then apply."
            : "Choose a destination and preview first."}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={onClose} disabled={applying}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={apply}
            disabled={!plan || applying || blockingError}
          >
            {applying ? "Applying…" : "Apply migration"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
