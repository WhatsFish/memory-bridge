import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { AgentId, MbConfig, TrashEntry } from "./types.js";
import { addMemoryIndexLine } from "./markdown.js";
import { ensureDir, readFileSafe } from "./util.js";

/**
 * A reversible trash. Two operations back everything memory-bridge does:
 *  - trashFile(): moves a file out of the way (used for deletes).
 *  - backup():    copies a file before it is overwritten (used by migrations),
 *                 so an apply can be rolled back.
 * Both record a TrashEntry in manifest.json; restore() puts things back.
 */
export class Trash {
  private readonly dir: string;
  private readonly manifestPath: string;

  constructor(cfg: MbConfig) {
    this.dir = cfg.trashDir;
    this.manifestPath = path.join(this.dir, "manifest.json");
  }

  list(): TrashEntry[] {
    const raw = readFileSafe(this.manifestPath);
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw) as TrashEntry[];
      return [...arr].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
    } catch {
      return [];
    }
  }

  private write(entries: TrashEntry[]): void {
    ensureDir(this.dir);
    fs.writeFileSync(this.manifestPath, JSON.stringify(entries, null, 2));
  }

  private add(entry: TrashEntry): void {
    const entries = this.list();
    entries.push(entry);
    this.write(entries);
  }

  private freshPath(originalPath: string): string {
    ensureDir(path.join(this.dir, "files"));
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const token = randomUUID().slice(0, 8);
    return path.join(this.dir, "files", `${stamp}-${token}-${path.basename(originalPath)}`);
  }

  /** Move a file into the trash (delete). Optionally records a removed MEMORY.md index line. */
  trashFile(
    originalPath: string,
    info: { itemId: string | null; title: string; agent: AgentId | null; indexEntry?: TrashEntry["indexEntry"] },
  ): TrashEntry {
    const trashedPath = this.freshPath(originalPath);
    fs.copyFileSync(originalPath, trashedPath);
    fs.rmSync(originalPath, { force: true });
    const entry: TrashEntry = {
      id: randomUUID(),
      originalPath,
      trashedPath,
      itemId: info.itemId,
      title: info.title,
      agent: info.agent,
      reason: "delete",
      deletedAt: new Date().toISOString(),
      indexEntry: info.indexEntry ?? null,
    };
    this.add(entry);
    return entry;
  }

  /** Copy a file before it is overwritten so the write can be rolled back. Original stays in place. */
  backup(originalPath: string, info: { title: string; agent: AgentId | null }): TrashEntry | null {
    if (!fs.existsSync(originalPath)) return null; // nothing to back up (new file)
    const trashedPath = this.freshPath(originalPath);
    fs.copyFileSync(originalPath, trashedPath);
    const entry: TrashEntry = {
      id: randomUUID(),
      originalPath,
      trashedPath,
      itemId: null,
      title: info.title,
      agent: info.agent,
      reason: "pre-write-backup",
      deletedAt: new Date().toISOString(),
      indexEntry: null,
    };
    this.add(entry);
    return entry;
  }

  /** Restore a trashed file back to its original location (and re-add its index line, if any). */
  restore(id: string): { ok: boolean; message: string } {
    const entries = this.list();
    const entry = entries.find((e) => e.id === id);
    if (!entry) return { ok: false, message: "Trash entry not found." };
    if (!fs.existsSync(entry.trashedPath)) return { ok: false, message: "Backed-up file is missing." };
    if (fs.existsSync(entry.originalPath)) {
      return { ok: false, message: `A file already exists at ${entry.originalPath}; not overwriting.` };
    }
    ensureDir(path.dirname(entry.originalPath));
    fs.copyFileSync(entry.trashedPath, entry.originalPath);
    if (entry.indexEntry) {
      const cur = readFileSafe(entry.indexEntry.memoryMdPath) ?? "";
      const file = path.basename(entry.originalPath);
      fs.writeFileSync(entry.indexEntry.memoryMdPath, addMemoryIndexLine(cur, file, entry.indexEntry.line));
    }
    fs.rmSync(entry.trashedPath, { force: true });
    this.write(entries.filter((e) => e.id !== id));
    return { ok: true, message: `Restored to ${entry.originalPath}` };
  }

  /** Permanently remove a trashed file + its manifest entry. */
  purge(id: string): { ok: boolean; message: string } {
    const entries = this.list();
    const entry = entries.find((e) => e.id === id);
    if (!entry) return { ok: false, message: "Trash entry not found." };
    fs.rmSync(entry.trashedPath, { force: true });
    this.write(entries.filter((e) => e.id !== id));
    return { ok: true, message: "Purged." };
  }

  /** Roll back a set of pre-write backups (used when a migration apply fails midway). */
  rollback(backupIds: string[]): void {
    const entries = this.list();
    for (const id of backupIds) {
      const e = entries.find((x) => x.id === id);
      if (e && fs.existsSync(e.trashedPath)) {
        ensureDir(path.dirname(e.originalPath));
        fs.copyFileSync(e.trashedPath, e.originalPath);
      }
    }
  }
}
