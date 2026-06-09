import fs from "node:fs";
import path from "node:path";
import type { Adapter, RenderedImport } from "./types.js";
import type { ImportProvenance, ImportTarget, MbConfig, MemoryItem, TrashEntry } from "../types.js";
import type { Trash } from "../trash.js";
import {
  buildIndexLine,
  parseFrontmatter,
  removeMemoryIndexLine,
  serializeFrontmatter,
  upsertManagedBlock,
  addMemoryIndexLine,
} from "../markdown.js";
import { decodeProjectDir, encodeProjectPath } from "../pathcodec.js";
import {
  fileExists,
  firstHeading,
  firstMeaningfulLine,
  listSubdirs,
  makeId,
  MAX_MEMORY_BYTES,
  nowIso,
  readFileSafe,
  sha1short,
  slugify,
  statSafe,
  whichSync,
} from "../util.js";

const VALID_TYPES = new Set(["user", "feedback", "project", "reference"]);

export const claudeAdapter: Adapter = {
  id: "claude-code",
  label: "Claude Code",

  detect(cfg) {
    const binPath = whichSync("claude");
    return {
      installed: Boolean(binPath) || fileExists(cfg.claudeDir),
      binPath,
      notes: [],
    };
  },

  scan(cfg) {
    const items: MemoryItem[] = [];
    items.push(...scanAtomic(cfg));
    items.push(...scanInstructions(cfg));
    return items;
  },

  writeEdit(_cfg, item, newBody) {
    if (item.format === "claude-atomic") {
      const text = serializeFrontmatter(item.frontmatter ?? {}, newBody);
      fs.writeFileSync(item.sourcePath, text);
    } else {
      fs.writeFileSync(item.sourcePath, newBody.endsWith("\n") ? newBody : newBody + "\n");
    }
  },

  remove(_cfg, item, trash): TrashEntry {
    if (!item.deletable || item.format !== "claude-atomic") {
      throw new Error("Only Claude atomic memories can be deleted; edit instruction files instead.");
    }
    const memoryMd = path.join(path.dirname(item.sourcePath), "MEMORY.md");
    let indexEntry: TrashEntry["indexEntry"] = null;
    let trimmedIndex: string | null = null;
    const idxText = readFileSafe(memoryMd);
    if (idxText !== null) {
      const { text, removed } = removeMemoryIndexLine(idxText, path.basename(item.sourcePath));
      if (removed) {
        indexEntry = { memoryMdPath: memoryMd, line: removed };
        trimmedIndex = text.endsWith("\n") ? text : text + "\n";
      }
    }
    // Trash the file first: this durably records the restore entry (including the
    // index line) BEFORE we mutate MEMORY.md, so a failure can never leave the index
    // edit committed with no way to undo it.
    const entry = trash.trashFile(item.sourcePath, {
      itemId: item.id,
      title: item.title,
      agent: "claude-code",
      indexEntry,
    });
    if (trimmedIndex !== null) {
      try {
        fs.writeFileSync(memoryMd, trimmedIndex);
      } catch (err) {
        trash.restore(entry.id); // roll the delete back so file + index stay consistent
        throw err;
      }
    }
    return entry;
  },

  importTargets(cfg): ImportTarget[] {
    const targets: ImportTarget[] = [];
    const homeEnc = encodeProjectPath(cfg.home);
    const homeMemDir = path.join(cfg.claudeProjectsDir, homeEnc, "memory");
    targets.push({
      id: `claude:fact:${homeEnc}`,
      agent: "claude-code",
      label: "Atomic memory → ~ (home project)",
      kind: "fact",
      format: "claude-atomic",
      path: homeMemDir,
      scope: "user",
      project: "~ (home)",
      exists: fileExists(homeMemDir),
    });

    for (const projDir of listSubdirs(cfg.claudeProjectsDir)) {
      const memDir = path.join(projDir, "memory");
      if (memDir === homeMemDir || !fileExists(memDir)) continue;
      const decoded = decodeProjectDir(path.basename(projDir), cfg);
      targets.push({
        id: `claude:fact:${path.basename(projDir)}`,
        agent: "claude-code",
        label: `Atomic memory → ${decoded.label}`,
        kind: "fact",
        format: "claude-atomic",
        path: memDir,
        scope: decoded.path === cfg.home ? "user" : "project",
        project: decoded.label,
        exists: true,
      });
    }

    targets.push({
      id: "claude:instr:usermd",
      agent: "claude-code",
      label: "Instruction block → ~/CLAUDE.md",
      kind: "instruction",
      format: "claude-md",
      path: cfg.claudeUserMd,
      scope: "user",
      project: null,
      exists: fileExists(cfg.claudeUserMd),
    });

    return targets;
  },

  renderImport(_cfg, item, target): RenderedImport {
    const crossAgent = item.agent !== "claude-code";
    if (target.kind === "fact") {
      const filename = `mb-${sha1short(item.id).slice(0, 8)}-${slugify(item.title, 32)}.md`;
      const filePath = path.join(target.path, filename);
      const fm = buildFactFrontmatter(item);
      const content = serializeFrontmatter(fm, item.body.trim() + "\n");
      const hook = item.description || firstMeaningfulLine(item.body) || item.title;
      const indexLine = buildIndexLine(item.title, filename, hook);
      const memoryMd = path.join(target.path, "MEMORY.md");
      return {
        targetPath: filePath,
        action: fileExists(filePath) ? "update-block" : "create-fact",
        apply: () => content,
        sideEffects: [
          {
            path: memoryMd,
            label: "MEMORY.md index",
            apply: (cur) => addMemoryIndexLine(cur ?? "", filename, indexLine),
          },
        ],
        status: "ok",
        message: crossAgent ? "Imported as a new Claude atomic memory." : null,
      };
    }

    // instruction target: idempotent managed block in CLAUDE.md
    const blockContent = `### ${item.title}\n\n${item.body.trim()}`;
    const meta = { from: `${item.agent}:${item.id}`, at: nowIso() };
    return {
      targetPath: target.path,
      action: target.exists ? "append-block" : "create-file",
      apply: (cur) => upsertManagedBlock(cur, item.id, meta, blockContent),
      status: "ok",
      message: null,
    };
  },
};

// --- internals ------------------------------------------------------------

function str(v: unknown): string {
  if (typeof v === "string") return v.trim();
  if (v == null) return "";
  return String(v).trim();
}

function detectImported(data: Record<string, unknown>): ImportProvenance | null {
  const ref = str(data.importedFrom);
  if (!ref && str(data.source) !== "memory-bridge") return null;
  const [fromAgent, fromId] = ref.includes(":") ? ref.split(":", 2) : ["", ""];
  return {
    fromAgent: (fromAgent as ImportProvenance["fromAgent"]) || "claude-code",
    fromId: fromId ?? "",
    fromPath: "",
    importedAt: str(data.importedAt),
  };
}

function scanAtomic(cfg: MbConfig): MemoryItem[] {
  const out: MemoryItem[] = [];
  for (const projDir of listSubdirs(cfg.claudeProjectsDir)) {
    const memDir = path.join(projDir, "memory");
    if (!fileExists(memDir)) continue;
    const decoded = decodeProjectDir(path.basename(projDir), cfg);
    let files: string[];
    try {
      files = fs.readdirSync(memDir).filter((f) => f.endsWith(".md") && f !== "MEMORY.md");
    } catch {
      continue;
    }
    for (const f of files) {
      const abs = path.join(memDir, f);
      const st = statSafe(abs);
      if (st && st.size > MAX_MEMORY_BYTES) continue;
      const raw = readFileSafe(abs);
      if (raw === null) continue;
      const { data, content } = parseFrontmatter(raw);
      const title = str(data.name) || firstHeading(content) || f.replace(/\.md$/, "");
      out.push({
        id: makeId("claude-code", abs),
        agent: "claude-code",
        kind: "fact",
        format: "claude-atomic",
        scope: decoded.path === cfg.home ? "user" : "project",
        project: decoded.label,
        projectPath: decoded.path,
        title,
        description: str(data.description) || firstMeaningfulLine(content) || null,
        type: VALID_TYPES.has(str(data.type)) ? str(data.type) : null,
        tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
        body: content,
        raw,
        frontmatter: data,
        sourcePath: abs,
        editable: true,
        deletable: true,
        imported: detectImported(data),
        bytes: st?.size ?? raw.length,
        mtimeMs: st?.mtimeMs ?? 0,
      });
    }
  }
  return out;
}

function scanInstructions(cfg: MbConfig): MemoryItem[] {
  const out: MemoryItem[] = [];
  const seen = new Set<string>();

  const pushDoc = (abs: string, scope: "user" | "project", project: string | null, projectPath: string | null) => {
    if (seen.has(abs) || !fileExists(abs)) return;
    seen.add(abs);
    const st = statSafe(abs);
    if (st && st.size > MAX_MEMORY_BYTES) return;
    const raw = readFileSafe(abs);
    if (raw === null) return;
    const rel = projectPath ? path.relative(projectPath, abs) : path.basename(abs);
    out.push({
      id: makeId("claude-code", abs),
      agent: "claude-code",
      kind: "instruction",
      format: "claude-md",
      scope,
      project,
      projectPath,
      title: scope === "user" ? "CLAUDE.md — user / global memory" : `${project} / ${rel}`,
      description: firstMeaningfulLine(raw) || null,
      type: null,
      tags: [],
      body: raw,
      raw,
      frontmatter: null,
      sourcePath: abs,
      editable: true,
      deletable: false,
      imported: null,
      bytes: st?.size ?? raw.length,
      mtimeMs: st?.mtimeMs ?? 0,
    });
  };

  pushDoc(cfg.claudeUserMd, "user", null, null);
  for (const root of cfg.scanRoots) {
    for (const name of ["CLAUDE.md", "CLAUDE.local.md"]) {
      const abs = path.join(root, name);
      if (abs === cfg.claudeUserMd) continue;
      pushDoc(abs, "project", path.basename(root), root);
    }
  }
  return out;
}

function buildFactFrontmatter(item: MemoryItem): Record<string, unknown> {
  const type = item.type && VALID_TYPES.has(item.type) ? item.type : "reference";
  return {
    name: item.title,
    description: item.description || firstMeaningfulLine(item.body) || item.title,
    type,
    source: "memory-bridge",
    importedFrom: `${item.agent}:${item.id}`,
    importedAt: nowIso(),
  };
}
