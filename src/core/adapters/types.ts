import type {
  AgentId,
  AgentNote,
  ImportTarget,
  MbConfig,
  MemoryItem,
  MigrationAction,
  TrashEntry,
} from "../types.js";
import type { Trash } from "../trash.js";

/** A pending write produced for one source item against one import target. */
export interface RenderedImport {
  targetPath: string; // primary file that will be written
  action: MigrationAction;
  /** Given the target file's current text (or null if absent), return its new full text. */
  apply: (current: string | null) => string;
  /** Extra files to write (e.g. the Claude MEMORY.md index). Folded independently. */
  sideEffects?: SideEffect[];
  status: "ok" | "warning" | "error";
  message: string | null;
}

export interface SideEffect {
  path: string;
  label: string;
  apply: (current: string | null) => string;
}

export interface AgentDetect {
  installed: boolean;
  binPath: string | null;
  notes: AgentNote[];
}

export interface Adapter {
  id: AgentId;
  label: string;
  detect(cfg: MbConfig): AgentDetect;
  scan(cfg: MbConfig): MemoryItem[];
  /** Rewrite an existing item's content in place. `newBody` is the editor's full body. */
  writeEdit(cfg: MbConfig, item: MemoryItem, newBody: string): void;
  /** Soft-delete an item (only invoked when item.deletable). */
  remove(cfg: MbConfig, item: MemoryItem, trash: Trash): TrashEntry;
  /** Places memory can be imported INTO for this agent. */
  importTargets(cfg: MbConfig): ImportTarget[];
  /** Produce the pending write for importing `item` into `target` (target belongs to this agent). */
  renderImport(cfg: MbConfig, item: MemoryItem, target: ImportTarget): RenderedImport;
}
