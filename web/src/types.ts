export type AgentId = "claude-code" | "copilot-cli";
export type MemoryKind = "fact" | "instruction";
export type MemoryFormat =
  | "claude-atomic"
  | "claude-md"
  | "copilot-global"
  | "agents-md"
  | "github-copilot-instructions"
  | "github-instructions";
export type Scope = "user" | "project";

export interface ImportProvenance {
  fromAgent: AgentId;
  fromId: string;
  fromPath: string;
  importedAt: string;
}

export interface MemoryItem {
  id: string;
  agent: AgentId;
  kind: MemoryKind;
  format: MemoryFormat;
  scope: Scope;
  project: string | null;
  projectPath: string | null;
  title: string;
  description: string | null;
  type: string | null;
  tags: string[];
  body: string;
  raw: string;
  frontmatter: Record<string, unknown> | null;
  sourcePath: string;
  editable: boolean;
  deletable: boolean;
  imported: ImportProvenance | null;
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

export interface ImportTarget {
  id: string;
  agent: AgentId;
  label: string;
  kind: MemoryKind;
  format: MemoryFormat;
  path: string;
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

export type MigrationAction =
  | "create-fact"
  | "create-file"
  | "append-block"
  | "update-block"
  | "skip";

export interface DiffHunk {
  path: string;
  before: string;
  after: string;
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
  diffs: DiffHunk[];
  warnings: string[];
}

export interface MigrationResult {
  applied: boolean;
  entries: MigrationPlanEntry[];
  diffs: DiffHunk[];
  backups: string[];
  changelog: string[];
  error: string | null;
}

export interface TrashEntry {
  id: string;
  originalPath: string;
  trashedPath: string;
  itemId: string | null;
  title: string;
  agent: AgentId | null;
  reason: "delete" | "pre-write-backup";
  deletedAt: string;
  indexEntry?: { memoryMdPath: string; line: string } | null;
}

// ---- API response envelopes ----
export interface AgentsResponse {
  agents: AgentInfo[];
}
export interface MemoriesResponse {
  items: MemoryItem[];
  total: number;
  grandTotal: number;
}
export interface MemoryResponse {
  item: MemoryItem;
}
export interface PutMemoryResponse {
  ok: true;
  item: MemoryItem;
}
export interface DeleteMemoryResponse {
  ok: true;
  trashEntry: TrashEntry;
}
export interface TargetsResponse {
  targets: ImportTarget[];
}
export interface PreviewResponse {
  plan: MigrationPlan;
}
export interface ApplyResponse {
  result: MigrationResult;
}
export interface TrashListResponse {
  entries: TrashEntry[];
}
export interface TrashMutationResponse {
  ok: boolean;
  message: string;
}

export interface MemoriesQuery {
  agent?: AgentId | "";
  kind?: MemoryKind | "";
  scope?: Scope | "";
  type?: string;
  project?: string;
  q?: string;
  imported?: "true" | "false" | "";
}
