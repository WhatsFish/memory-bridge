import path from "node:path";
import type { AgentInfo, AgentLocation, MbConfig, MemoryFormat, MemoryItem } from "./types.js";
import { adapters, getAdapter } from "./adapters/index.js";
import { fileExists } from "./util.js";

export interface MemoryQuery {
  agent?: string;
  kind?: string;
  scope?: string;
  type?: string;
  project?: string;
  format?: string;
  imported?: string; // "true" | "false"
  q?: string;
}

export interface StoreSnapshot {
  items: MemoryItem[];
  agents: AgentInfo[];
}

const FORMAT_LABEL: Record<MemoryFormat, string> = {
  "claude-atomic": "Atomic memories",
  "claude-md": "CLAUDE.md instruction docs",
  "copilot-global": "Global copilot-instructions.md",
  "agents-md": "AGENTS.md",
  "github-copilot-instructions": ".github/copilot-instructions.md",
  "github-instructions": ".github/instructions",
};

export function scanAll(cfg: MbConfig): MemoryItem[] {
  const items: MemoryItem[] = [];
  for (const adapter of adapters) {
    try {
      items.push(...adapter.scan(cfg));
    } catch (err) {
      console.error(`[memory-bridge] ${adapter.id} scan failed:`, (err as Error).message);
    }
  }
  return items.sort((a, b) => b.mtimeMs - a.mtimeMs || a.title.localeCompare(b.title));
}

export function getById(cfg: MbConfig, id: string): MemoryItem | null {
  return scanAll(cfg).find((i) => i.id === id) ?? null;
}

export function queryItems(items: MemoryItem[], query: MemoryQuery): MemoryItem[] {
  const q = (query.q ?? "").trim().toLowerCase();
  return items.filter((item) => {
    if (query.agent && item.agent !== query.agent) return false;
    if (query.kind && item.kind !== query.kind) return false;
    if (query.scope && item.scope !== query.scope) return false;
    if (query.type && (item.type ?? "") !== query.type) return false;
    if (query.format && item.format !== query.format) return false;
    if (query.project && (item.project ?? "") !== query.project) return false;
    if (query.imported === "true" && !item.imported) return false;
    if (query.imported === "false" && item.imported) return false;
    if (q) {
      const hay = [
        item.title,
        item.description ?? "",
        item.body,
        item.project ?? "",
        item.type ?? "",
        item.agent,
        item.format,
        item.tags.join(" "),
      ]
        .join("\n")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function buildAgents(cfg: MbConfig, items: MemoryItem[]): AgentInfo[] {
  return adapters.map((adapter) => {
    const own = items.filter((i) => i.agent === adapter.id);
    const detect = adapter.detect(cfg);
    const fact = own.filter((i) => i.kind === "fact").length;
    const instruction = own.filter((i) => i.kind === "instruction").length;
    return {
      id: adapter.id,
      label: adapter.label,
      installed: detect.installed,
      binPath: detect.binPath,
      notes: detect.notes,
      counts: { fact, instruction, total: own.length },
      importTargets: safe(() => adapter.importTargets(cfg), []),
      locations: buildLocations(own),
    };
  });
}

function buildLocations(items: MemoryItem[]): AgentLocation[] {
  const byFormat = new Map<MemoryFormat, MemoryItem[]>();
  for (const item of items) {
    const arr = byFormat.get(item.format) ?? [];
    arr.push(item);
    byFormat.set(item.format, arr);
  }
  const out: AgentLocation[] = [];
  for (const [format, group] of byFormat) {
    const first = group[0]!;
    const repPath = group.length === 1 ? first.sourcePath : path.dirname(first.sourcePath);
    out.push({
      label: FORMAT_LABEL[format],
      path: repPath,
      kind: first.kind,
      format,
      exists: fileExists(first.sourcePath),
      count: group.length,
    });
  }
  return out.sort((a, b) => b.count - a.count);
}

export function snapshot(cfg: MbConfig): StoreSnapshot {
  const items = scanAll(cfg);
  return { items, agents: buildAgents(cfg, items) };
}

export { getAdapter };

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}
