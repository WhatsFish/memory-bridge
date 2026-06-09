// ---------------------------------------------------------------------------
// memory-bridge core contract
//
// Everything in the app (adapters, store, migration engine, HTTP API, web UI)
// composes against the types in this file. Keep it the single source of truth.
// ---------------------------------------------------------------------------

export type AgentId = "claude-code" | "copilot-cli";

/** "fact" = an atomic, individually-prunable memory. "instruction" = a doc the agent loads verbatim. */
export type MemoryKind = "fact" | "instruction";

export type MemoryFormat =
  | "claude-atomic" //  ~/.claude/projects/<enc>/memory/<slug>.md  (one fact + frontmatter)
  | "claude-md" //  CLAUDE.md / CLAUDE.local.md instruction doc
  | "copilot-global" //  ~/.copilot/copilot-instructions.md
  | "agents-md" //  AGENTS.md
  | "github-copilot-instructions" //  .github/copilot-instructions.md
  | "github-instructions"; //  .github/instructions/**/*.instructions.md

/** "user" = global/account-wide. "project" = tied to a specific repo/project root. */
export type Scope = "user" | "project";

/** Provenance stamped onto anything memory-bridge itself wrote during a migration. */
export interface ImportProvenance {
  fromAgent: AgentId;
  fromId: string;
  fromPath: string;
  importedAt: string; // ISO timestamp
}

/** A single normalized memory, regardless of which agent it came from. */
export interface MemoryItem {
  id: string; // stable, URL-safe; deterministic from agent + backing path
  agent: AgentId;
  kind: MemoryKind;
  format: MemoryFormat;
  scope: Scope;
  project: string | null; // human label of owning project/repo (null = user-global)
  projectPath: string | null; // absolute path of owning project root
  title: string;
  description: string | null;
  type: string | null; // claude-atomic frontmatter `type` (user|feedback|project|reference)
  tags: string[];
  body: string; // markdown content with frontmatter stripped
  raw: string; // full original file text (frontmatter + body)
  frontmatter: Record<string, unknown> | null;
  sourcePath: string; // absolute path of the backing file
  editable: boolean; // body can be written back in place
  deletable: boolean; // can be soft-deleted (only atomic facts by default)
  imported: ImportProvenance | null; // set if memory-bridge wrote this
  bytes: number;
  mtimeMs: number;
}

export interface AgentNote {
  level: "info" | "warning";
  title: string;
  body: string;
  url?: string;
}

export interface AgentLocation {
  label: string;
  path: string;
  kind: MemoryKind;
  format: MemoryFormat;
  exists: boolean;
  count: number;
}

/** A place memory can be imported INTO for a given agent. */
export interface ImportTarget {
  id: string; // opaque, used in MigrationRequest
  agent: AgentId;
  label: string; // e.g. "Global — ~/.copilot/copilot-instructions.md"
  kind: MemoryKind; // 'instruction' (managed block) | 'fact' (new atomic file)
  format: MemoryFormat;
  path: string; // target file (instruction) or memory dir (fact)
  scope: Scope;
  project: string | null;
  exists: boolean;
}

export interface AgentInfo {
  id: AgentId;
  label: string;
  installed: boolean;
  binPath: string | null;
  locations: AgentLocation[];
  importTargets: ImportTarget[];
  notes: AgentNote[];
  counts: { fact: number; instruction: number; total: number };
}

// --- migration ------------------------------------------------------------

export type MigrationAction =
  | "create-fact" // write a new claude-atomic file (+ MEMORY.md line)
  | "create-file" // create a new instruction file with one managed block
  | "append-block" // append a managed block to an existing instruction file
  | "update-block" // replace an existing managed block with the same id
  | "skip";

export interface DiffHunk {
  path: string;
  before: string; // current file content ("" if file absent)
  after: string; // proposed file content
}

export interface MigrationPlanEntry {
  itemId: string;
  itemTitle: string;
  fromAgent: AgentId;
  action: MigrationAction;
  targetPath: string;
  status: "ok" | "warning" | "error";
  message: string | null;
}

export interface MigrationPlan {
  targetId: string;
  target: ImportTarget;
  entries: MigrationPlanEntry[];
  diffs: DiffHunk[]; // one per file touched (target + side effects), already folded
  warnings: string[];
}

export interface MigrationRequest {
  itemIds: string[];
  targetId: string;
}

export interface MigrationResult {
  applied: boolean;
  entries: MigrationPlanEntry[];
  diffs: DiffHunk[];
  backups: string[]; // trash backup ids created
  changelog: string[];
  error: string | null;
}

// --- trash ----------------------------------------------------------------

export interface TrashEntry {
  id: string;
  originalPath: string;
  trashedPath: string;
  itemId: string | null;
  title: string;
  agent: AgentId | null;
  reason: "delete" | "pre-write-backup";
  deletedAt: string; // ISO
  /** For claude-atomic deletes: the MEMORY.md index line that was removed, so restore can re-add it. */
  indexEntry?: { memoryMdPath: string; line: string } | null;
}

// --- config ---------------------------------------------------------------

export interface MbConfig {
  home: string;
  claudeDir: string; // ~/.claude
  claudeProjectsDir: string; // ~/.claude/projects
  claudeUserMd: string; // ~/CLAUDE.md
  copilotHome: string; // ~/.copilot
  copilotGlobalInstructions: string; // ~/.copilot/copilot-instructions.md
  scanRoots: string[]; // repo/project roots scanned for instruction files
  dataDir: string; // ~/.local/share/memory-bridge
  trashDir: string; // dataDir/trash
  port: number;
  host: string;
}
