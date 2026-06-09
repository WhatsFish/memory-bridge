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
    if (raw === null || raw.trim() === "") return [];
    let arr: TrashEntry[];
    try {
      arr = JSON.parse(raw) as TrashEntry[];
    } catch {
      // A non-empty but unparseable manifest must NOT silently become [] — the next
      // write would then discard every real trash/backup entry. Fail loudly instead.
      throw new Error(
        `Trash manifest is corrupt: ${this.manifestPath}. Move it aside (the backed-up files in ${this.dir}/files are intact) before deleting or migrating again.`,
      );
    }
    return [...arr].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  private write(entries: TrashEntry[]): void {
    ensureDir(this.dir);
    // Atomic: write to a temp file then rename, so an interrupted write can never
    // leave a half-written (corrupt) manifest.json.
    const tmp = `${this.manifestPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(entries, null, 2));
    fs.renameSync(tmp, this.manifestPath);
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
    // Record the restore entry durably BEFORE removing the original. If the manifest
    // write fails (corrupt manifest, disk full), clean up the copy and leave the
    // original untouched — nothing is lost.
    try {
      this.add(entry);
    } catch (err) {
      try {
        fs.rmSync(trashedPath, { force: true });
      } catch {
        /* best effort */
      }
      throw err;
    }
    fs.rmSync(originalPath, { force: true });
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
  restore(id: string): { ok: boolean; code: "ok" | "not-found" | "missing" | "exists"; message: string } {
    const entry = this.list().find((e) => e.id === id);
    if (!entry) return { ok: false, code: "not-found", message: "Trash entry not found." };
    if (!fs.existsSync(entry.trashedPath)) return { ok: false, code: "missing", message: "Backed-up file is missing." };
    if (fs.existsSync(entry.originalPath)) {
      if (entry.reason === "pre-write-backup") {
        // Undo a migration: preserve the current (post-migration) version as its own
        // restorable backup first, then overwrite with the pre-write content.
        this.backup(entry.originalPath, { title: `${path.basename(entry.originalPath)} (pre-undo)`, agent: entry.agent });
      } else {
        return { ok: false, code: "exists", message: `A file already exists at ${entry.originalPath}; not overwriting.` };
      }
    }
    ensureDir(path.dirname(entry.originalPath));
    fs.copyFileSync(entry.trashedPath, entry.originalPath);
    if (entry.indexEntry) {
      const cur = readFileSafe(entry.indexEntry.memoryMdPath) ?? "";
      const file = path.basename(entry.originalPath);
      fs.writeFileSync(entry.indexEntry.memoryMdPath, addMemoryIndexLine(cur, file, entry.indexEntry.line));
    }
    // Persist the manifest drop (re-listing so any backup() above is preserved) and
    // only then remove the trashed copy, so a mid-restore failure stays recoverable.
    this.write(this.list().filter((e) => e.id !== id));
    fs.rmSync(entry.trashedPath, { force: true });
    return { ok: true, code: "ok", message: `Restored to ${entry.originalPath}` };
  }

  /** Permanently remove a trashed file + its manifest entry. */
  purge(id: string): { ok: boolean; code: "ok" | "not-found"; message: string } {
    const entries = this.list();
    const entry = entries.find((e) => e.id === id);
    if (!entry) return { ok: false, code: "not-found", message: "Trash entry not found." };
    fs.rmSync(entry.trashedPath, { force: true });
    this.write(entries.filter((e) => e.id !== id));
    return { ok: true, code: "ok", message: "Purged." };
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
