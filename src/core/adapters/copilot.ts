import fs from "node:fs";
import path from "node:path";
import type { Adapter, RenderedImport } from "./types.js";
import type { AgentNote, ImportTarget, MbConfig, MemoryFormat, MemoryItem, Scope, TrashEntry } from "../types.js";
import type { Trash } from "../trash.js";
import { upsertManagedBlock } from "../markdown.js";
import {
  fileExists,
  firstMeaningfulLine,
  makeId,
  MAX_MEMORY_BYTES,
  nowIso,
  readFileSafe,
  sha1short,
  statSafe,
  whichSync,
} from "../util.js";

const CLOUD_NOTE: AgentNote = {
  level: "info",
  title: "Cross-session memory is cloud-managed",
  body:
    "Copilot CLI's long-term, cross-session memory (user preferences + repository facts) lives in the " +
    "GitHub Copilot Memory service — in your GitHub account, not on disk. memory-bridge reads and writes " +
    "only Copilot's local instruction files (AGENTS.md, copilot-instructions.md, .github/instructions). " +
    "Manage cloud memories in the GitHub UI.",
  url: "https://github.com/settings/copilot/memory",
};

export const copilotAdapter: Adapter = {
  id: "copilot-cli",
  label: "GitHub Copilot CLI",

  detect(cfg) {
    const binPath = whichSync("copilot");
    return {
      installed: Boolean(binPath) || fileExists(cfg.copilotHome),
      binPath,
      notes: [CLOUD_NOTE],
    };
  },

  scan(cfg) {
    const out: MemoryItem[] = [];
    const seen = new Set<string>();

    const pushDoc = (
      abs: string,
      format: MemoryFormat,
      scope: Scope,
      project: string | null,
      projectPath: string | null,
    ) => {
      if (seen.has(abs) || !fileExists(abs)) return;
      seen.add(abs);
      const st = statSafe(abs);
      if (st && st.size > MAX_MEMORY_BYTES) return;
      const raw = readFileSafe(abs);
      if (raw === null) return;
      const rel = projectPath ? path.relative(projectPath, abs) : path.basename(abs);
      out.push({
        id: makeId("copilot-cli", abs),
        agent: "copilot-cli",
        kind: "instruction",
        format,
        scope,
        project,
        projectPath,
        title: scope === "user" ? "copilot-instructions.md — global" : `${project} / ${rel}`,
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

    pushDoc(cfg.copilotGlobalInstructions, "copilot-global", "user", null, null);

    for (const root of cfg.scanRoots) {
      const label = path.basename(root);
      pushDoc(path.join(root, "AGENTS.md"), "agents-md", "project", label, root);
      pushDoc(path.join(root, ".github", "copilot-instructions.md"), "github-copilot-instructions", "project", label, root);
      for (const abs of listInstructionFiles(path.join(root, ".github", "instructions"))) {
        pushDoc(abs, "github-instructions", "project", label, root);
      }
    }
    return out;
  },

  writeEdit(_cfg, item, newBody) {
    fs.writeFileSync(item.sourcePath, newBody.endsWith("\n") ? newBody : newBody + "\n");
  },

  remove(_cfg, _item, _trash): TrashEntry {
    throw new Error("Copilot instruction files are not deletable from memory-bridge; edit them instead.");
  },

  importTargets(cfg): ImportTarget[] {
    const targets: ImportTarget[] = [];
    targets.push({
      id: "copilot:instr:global",
      agent: "copilot-cli",
      label: "Instruction block → ~/.copilot/copilot-instructions.md (global)",
      kind: "instruction",
      format: "copilot-global",
      path: cfg.copilotGlobalInstructions,
      scope: "user",
      project: null,
      exists: fileExists(cfg.copilotGlobalInstructions),
    });

    const seen = new Set<string>([cfg.copilotGlobalInstructions]);
    for (const root of cfg.scanRoots) {
      const label = path.basename(root);
      const candidates: Array<{ p: string; fmt: MemoryFormat }> = [
        { p: path.join(root, "AGENTS.md"), fmt: "agents-md" },
        { p: path.join(root, ".github", "copilot-instructions.md"), fmt: "github-copilot-instructions" },
      ];
      for (const { p, fmt } of candidates) {
        if (seen.has(p) || !fileExists(p)) continue; // only offer existing repo files
        seen.add(p);
        targets.push({
          id: `copilot:instr:${sha1short(p)}`,
          agent: "copilot-cli",
          label: `Instruction block → ${label}/${path.relative(root, p)}`,
          kind: "instruction",
          format: fmt,
          path: p,
          scope: "project",
          project: label,
          exists: true,
        });
      }
    }
    return targets;
  },

  renderImport(_cfg, item, target): RenderedImport {
    const blockContent = `### ${item.title}\n\n${item.body.trim()}`;
    const meta = { from: `${item.agent}:${item.id}`, at: nowIso() };
    return {
      targetPath: target.path,
      action: target.exists ? "append-block" : "create-file",
      apply: (cur) => upsertManagedBlock(cur, item.id, meta, blockContent),
      status: "ok",
      message: item.agent !== "copilot-cli" ? "Imported as a managed block in a Copilot instruction file." : null,
    };
  },
};

/** Recursively list *.instructions.md under a directory (bounded depth). */
function listInstructionFiles(dir: string, depth = 0): string[] {
  if (depth > 4 || !fileExists(dir)) return [];
  const out: string[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...listInstructionFiles(abs, depth + 1));
    else if (e.isFile() && e.name.endsWith(".instructions.md")) out.push(abs);
  }
  return out;
}
