import fs from "node:fs";
import path from "node:path";
import type {
  DiffHunk,
  ImportTarget,
  MbConfig,
  MemoryItem,
  MigrationPlan,
  MigrationPlanEntry,
  MigrationRequest,
  MigrationResult,
} from "./types.js";
import { adapters, getAdapter } from "./adapters/index.js";
import type { Trash } from "./trash.js";
import { ensureDir, fileExists, readFileSafe } from "./util.js";

export function findTarget(cfg: MbConfig, targetId: string): ImportTarget | null {
  for (const adapter of adapters) {
    const t = adapter.importTargets(cfg).find((x) => x.id === targetId);
    if (t) return t;
  }
  return null;
}

interface FileFold {
  label: string;
  fns: Array<(cur: string | null) => string>;
}

/** Build a migration plan: resolve target + items, fold all writes per file, compute diffs. */
export function planMigration(cfg: MbConfig, allItems: MemoryItem[], req: MigrationRequest): MigrationPlan {
  const target = findTarget(cfg, req.targetId);
  if (!target) {
    return {
      targetId: req.targetId,
      target: missingTarget(req.targetId),
      entries: [],
      diffs: [],
      warnings: [`Unknown import target: ${req.targetId}`],
    };
  }
  const adapter = getAdapter(target.agent);
  const byId = new Map(allItems.map((i) => [i.id, i]));
  const warnings: string[] = [];
  const entries: MigrationPlanEntry[] = [];
  const folds = new Map<string, FileFold>();

  const addFold = (p: string, label: string, fn: (cur: string | null) => string) => {
    const f = folds.get(p) ?? { label, fns: [] };
    f.fns.push(fn);
    folds.set(p, f);
  };

  for (const id of req.itemIds) {
    const item = byId.get(id);
    if (!item) {
      warnings.push(`Item not found (skipped): ${id}`);
      continue;
    }
    let rendered;
    try {
      rendered = adapter.renderImport(cfg, item, target);
    } catch (err) {
      entries.push({
        itemId: id,
        itemTitle: item.title,
        fromAgent: item.agent,
        action: "skip",
        targetPath: target.path,
        status: "error",
        message: (err as Error).message,
      });
      continue;
    }
    entries.push({
      itemId: id,
      itemTitle: item.title,
      fromAgent: item.agent,
      action: rendered.action,
      targetPath: rendered.targetPath,
      status: rendered.status,
      message: rendered.message,
    });
    addFold(rendered.targetPath, "target", rendered.apply);
    for (const se of rendered.sideEffects ?? []) addFold(se.path, se.label, se.apply);
  }

  const diffs: DiffHunk[] = [];
  for (const [p, fold] of folds) {
    const current = readFileSafe(p); // null when the file does not exist yet
    let acc: string | null = current;
    for (const fn of fold.fns) acc = fn(acc);
    diffs.push({ path: p, before: current ?? "", after: acc ?? "" });
  }

  return { targetId: req.targetId, target, entries, diffs, warnings };
}

/** Apply a migration: back up every existing file, write all, roll back on any failure. */
export function applyMigration(
  cfg: MbConfig,
  allItems: MemoryItem[],
  req: MigrationRequest,
  trash: Trash,
): MigrationResult {
  const plan = planMigration(cfg, allItems, req);
  const changelog: string[] = [];
  const backups: string[] = [];
  const created: string[] = [];

  const fatal = plan.warnings.find((w) => w.startsWith("Unknown import target"));
  if (fatal) {
    return { applied: false, entries: plan.entries, diffs: plan.diffs, backups, changelog, error: fatal };
  }
  if (plan.diffs.length === 0) {
    return { applied: false, entries: plan.entries, diffs: plan.diffs, backups, changelog, error: "Nothing to write." };
  }
  // Only touch files whose content actually changes — a re-import of unchanged
  // memory must not create a backup or rewrite the file.
  const changed = plan.diffs.filter((d) => d.before !== d.after);
  if (changed.length === 0) {
    return {
      applied: true,
      entries: plan.entries,
      diffs: plan.diffs,
      backups,
      changelog: ["No changes needed — target is already up to date."],
      error: null,
    };
  }

  try {
    for (const diff of changed) {
      const existed = fileExists(diff.path);
      if (existed) {
        const entry = trash.backup(diff.path, { title: path.basename(diff.path), agent: plan.target.agent });
        if (entry) backups.push(entry.id);
      } else {
        created.push(diff.path);
      }
    }
    for (const diff of changed) {
      ensureDir(path.dirname(diff.path));
      const content = diff.after.endsWith("\n") ? diff.after : diff.after + "\n";
      fs.writeFileSync(diff.path, content);
      changelog.push(`${created.includes(diff.path) ? "created" : "wrote"} ${diff.path}`);
    }
    return { applied: true, entries: plan.entries, diffs: plan.diffs, backups, changelog, error: null };
  } catch (err) {
    // roll back: restore backed-up originals, remove freshly-created files
    trash.rollback(backups);
    for (const id of backups) trash.purge(id);
    for (const f of created) {
      try {
        if (fileExists(f)) fs.rmSync(f, { force: true });
      } catch {
        /* best effort */
      }
    }
    return {
      applied: false,
      entries: plan.entries,
      diffs: plan.diffs,
      backups: [],
      changelog,
      error: (err as Error).message,
    };
  }
}

function missingTarget(id: string): ImportTarget {
  return {
    id,
    agent: "claude-code",
    label: "(unknown)",
    kind: "instruction",
    format: "claude-md",
    path: "",
    scope: "user",
    project: null,
    exists: false,
  };
}
