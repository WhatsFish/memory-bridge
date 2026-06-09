import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AgentId } from "./types.js";

export function sha1short(input: string, len = 12): string {
  return createHash("sha1").update(input).digest("hex").slice(0, len);
}

/** Stable, URL-safe id for a memory backed by an absolute file path (+ optional locator). */
export function makeId(agent: AgentId, absPath: string, locator = ""): string {
  return `${agent}__${sha1short(`${absPath}::${locator}`)}`;
}

export function slugify(input: string, maxLen = 48): string {
  const s = input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const sliced = s.slice(0, maxLen).replace(/-$/g, "");
  return sliced || "memory";
}

export function fileExists(p: string): boolean {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

export function readFileSafe(p: string): string | null {
  try {
    return fs.readFileSync(p, "utf8");
  } catch {
    return null;
  }
}

export function statSafe(p: string): fs.Stats | null {
  try {
    return fs.statSync(p);
  } catch {
    return null;
  }
}

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

/** Immediate subdirectories of `dir` (absolute paths), excluding dotfiles. */
export function listSubdirs(dir: string): string[] {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => path.join(dir, e.name));
  } catch {
    return [];
  }
}

/** First non-empty markdown line, with leading "#"s and inline markdown trimmed. */
export function firstMeaningfulLine(md: string, maxLen = 120): string {
  for (const rawLine of md.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("<!--")) continue;
    const cleaned = line
      .replace(/^#+\s*/, "")
      .replace(/^[-*]\s+/, "")
      .replace(/[*_`>]/g, "")
      .trim();
    if (cleaned) return cleaned.length > maxLen ? cleaned.slice(0, maxLen - 1) + "…" : cleaned;
  }
  return "";
}

/** First markdown heading text, if any. */
export function firstHeading(md: string): string | null {
  const m = md.match(/^#{1,6}\s+(.+)$/m);
  return m && m[1] ? m[1].trim() : null;
}

/** Collapse an absolute path to use ~ for display. */
export function tildify(p: string, home: string): string {
  if (p === home) return "~";
  if (p.startsWith(home + path.sep)) return "~" + p.slice(home.length);
  return p;
}

export function isPathInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export function uniq<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}

/** Locate an executable on PATH without spawning a subprocess. */
export function whichSync(name: string): string | null {
  const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    const candidate = path.join(dir, name);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      /* keep looking */
    }
  }
  return null;
}

export const nowIso = (): string => new Date().toISOString();

/** Files larger than this are skipped during scans (a memory/instruction file this big is pathological). */
export const MAX_MEMORY_BYTES = 2 * 1024 * 1024;

