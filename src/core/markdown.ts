import matter from "gray-matter";
import yaml from "js-yaml";

// --- frontmatter ----------------------------------------------------------

export interface ParsedDoc {
  data: Record<string, unknown>;
  content: string; // body with frontmatter stripped
  hasFrontmatter: boolean;
}

export function parseFrontmatter(raw: string): ParsedDoc {
  try {
    const parsed = matter(raw);
    const hasFrontmatter = Object.keys(parsed.data ?? {}).length > 0 || /^---\s*\r?\n/.test(raw);
    return {
      data: (parsed.data ?? {}) as Record<string, unknown>,
      content: parsed.content.replace(/^\s*\n/, ""),
      hasFrontmatter,
    };
  } catch {
    return { data: {}, content: raw, hasFrontmatter: false };
  }
}

/**
 * Serialize body + ordered frontmatter back to a full file string.
 *
 * We assemble the document manually with js-yaml instead of `matter.stringify`,
 * because matter.stringify re-parses the body for frontmatter — so a body that
 * itself begins with `---` would be silently swallowed (or throw a YAMLException).
 * Concatenating avoids touching the body entirely.
 */
export function serializeFrontmatter(data: Record<string, unknown>, content: string): string {
  const body = content.endsWith("\n") ? content : content + "\n";
  if (!data || Object.keys(data).length === 0) return body;
  const fm = yaml.dump(data, { lineWidth: -1, noRefs: true }); // preserves key insertion order
  return `---\n${fm}---\n${body}`;
}

// --- MEMORY.md index ------------------------------------------------------

export interface IndexLine {
  raw: string;
  title: string;
  file: string;
  hook: string;
}

const INDEX_LINE_RE = /^-\s*\[(.*?)\]\(([^)]+)\)\s*(?:[—–-]\s*(.*))?$/;

export function parseMemoryIndex(text: string): IndexLine[] {
  const out: IndexLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(INDEX_LINE_RE);
    if (m) out.push({ raw, title: m[1] ?? "", file: m[2] ?? "", hook: (m[3] ?? "").trim() });
  }
  return out;
}

export function buildIndexLine(title: string, file: string, hook: string): string {
  const h = hook ? ` — ${hook}` : "";
  return `- [${title}](${file})${h}`;
}

/** Append an index line for `file` if one does not already exist. */
export function addMemoryIndexLine(text: string, file: string, line: string): string {
  const exists = parseMemoryIndex(text).some((l) => l.file === file);
  if (exists) return text;
  const base = text.replace(/\s*$/, "");
  return (base ? base + "\n" : "") + line + "\n";
}

/** Remove the index line referencing `file`. Returns new text + the removed raw line (or null). */
export function removeMemoryIndexLine(text: string, file: string): { text: string; removed: string | null } {
  const lines = text.split(/\r?\n/);
  let removed: string | null = null;
  const kept = lines.filter((raw) => {
    const m = raw.match(INDEX_LINE_RE);
    if (m && m[2] === file && removed === null) {
      removed = raw;
      return false;
    }
    return true;
  });
  // collapse a possible double blank line left behind
  return { text: kept.join("\n").replace(/\n{3,}/g, "\n\n"), removed };
}

// --- managed blocks (for instruction files) -------------------------------

export interface ManagedBlock {
  id: string;
  meta: Record<string, string>;
  content: string;
}

const BLOCK_OPEN = (id: string) => `memory-bridge:item id=${id}`;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function blockRegex(id: string): RegExp {
  const open = `<!--\\s*memory-bridge:item\\s+id=${escapeRe(id)}\\b[^>]*-->`;
  const close = `<!--\\s*/memory-bridge:item\\s+id=${escapeRe(id)}\\s*-->`;
  return new RegExp(`${open}[\\s\\S]*?${close}`, "g");
}

const ANY_BLOCK_RE =
  /<!--\s*memory-bridge:item\s+id=([^\s>]+)([^>]*)-->\r?\n([\s\S]*?)\r?\n?<!--\s*\/memory-bridge:item\s+id=\1\s*-->/g;

export function renderManagedBlock(id: string, meta: Record<string, string>, content: string): string {
  const metaStr = Object.entries(meta)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");
  const open = `<!-- ${BLOCK_OPEN(id)}${metaStr ? " " + metaStr : ""} -->`;
  const close = `<!-- /memory-bridge:item id=${id} -->`;
  return `${open}\n${content.replace(/\s*$/, "")}\n${close}`;
}

function parseMeta(metaStr: string): Record<string, string> {
  const meta: Record<string, string> = {};
  for (const pair of metaStr.trim().split(/\s+/)) {
    const eq = pair.indexOf("=");
    if (eq > 0) meta[pair.slice(0, eq)] = pair.slice(eq + 1);
  }
  return meta;
}

/** Extract a single managed block's inner content + meta by id, if present. */
function extractBlock(text: string, id: string): { content: string; meta: Record<string, string> } | null {
  const open = `<!--\\s*memory-bridge:item\\s+id=${escapeRe(id)}\\b([^>]*)-->`;
  const close = `<!--\\s*/memory-bridge:item\\s+id=${escapeRe(id)}\\s*-->`;
  const m = text.match(new RegExp(`${open}\\r?\\n([\\s\\S]*?)\\r?\\n?${close}`));
  if (!m) return null;
  return { meta: parseMeta(m[1] ?? ""), content: (m[2] ?? "").trim() };
}

/** Insert (or replace if already present) a managed block by id. Returns new file text. */
export function upsertManagedBlock(
  fileText: string | null,
  id: string,
  meta: Record<string, string>,
  content: string,
): string {
  const existing = fileText ?? "";
  const found = extractBlock(existing, id);
  if (found) {
    // Idempotent: when content and provenance are unchanged, leave the block (and
    // its original `at` timestamp) intact so a re-import produces no spurious diff.
    if (found.content === content.trim() && found.meta.from === meta.from) {
      return existing;
    }
    return existing.replace(blockRegex(id), renderManagedBlock(id, meta, content));
  }
  const base = existing.replace(/\s*$/, "");
  const sep = base ? "\n\n" : "";
  return base + sep + renderManagedBlock(id, meta, content) + "\n";
}

export function removeManagedBlock(fileText: string, id: string): { text: string; removed: boolean } {
  const removed = blockRegex(id).test(fileText);
  const text = fileText.replace(blockRegex(id), "").replace(/\n{3,}/g, "\n\n").replace(/^\s*\n/, "");
  return { text, removed };
}

export function listManagedBlocks(fileText: string): ManagedBlock[] {
  const out: ManagedBlock[] = [];
  for (const m of fileText.matchAll(ANY_BLOCK_RE)) {
    const meta: Record<string, string> = {};
    for (const pair of (m[2] ?? "").trim().split(/\s+/)) {
      const eq = pair.indexOf("=");
      if (eq > 0) meta[pair.slice(0, eq)] = pair.slice(eq + 1);
    }
    out.push({ id: m[1] ?? "", meta, content: (m[3] ?? "").trim() });
  }
  return out;
}
