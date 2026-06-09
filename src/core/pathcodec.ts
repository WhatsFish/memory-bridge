import path from "node:path";
import type { MbConfig } from "./types.js";
import { fileExists, listSubdirs, uniq } from "./util.js";

/**
 * Claude Code names each project's state directory by replacing every "/" in the
 * project's absolute cwd with "-". Encoding is therefore trivial; decoding is
 * ambiguous because real "-" characters in directory names (e.g. "youtube-clips")
 * are indistinguishable from path separators.
 *
 * We resolve the ambiguity by building a forward map from real, on-disk project
 * roots (home, its subdirs, and configured scan roots) and matching exactly,
 * then fall back to a filesystem-guided walk, then a naive replace.
 */
export function encodeProjectPath(absPath: string): string {
  return absPath.replace(/\//g, "-");
}

export function decodeProjectDir(dirName: string, cfg: MbConfig): { path: string; label: string; exact: boolean } {
  const candidates = uniq([cfg.home, ...listSubdirs(cfg.home), path.join(cfg.home, "src"), ...cfg.scanRoots]);
  for (const c of candidates) {
    if (encodeProjectPath(c) === dirName) {
      return { path: c, label: projectLabel(c, cfg.home), exact: true };
    }
  }
  const walked = decodeByFs(dirName);
  if (walked && fileExists(walked)) {
    return { path: walked, label: projectLabel(walked, cfg.home), exact: true };
  }
  const naive = naiveDecode(dirName);
  return { path: naive, label: projectLabel(naive, cfg.home), exact: false };
}

function decodeByFs(dirName: string): string | null {
  if (!dirName.startsWith("-")) return null;
  const tokens = dirName.slice(1).split("-");
  if (tokens.length === 0) return null;
  let cur = "/" + tokens[0];
  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i]!;
    const sep = cur + "/" + tok;
    const join = cur + "-" + tok;
    const sepOk = fileExists(sep);
    const joinOk = fileExists(join);
    if (sepOk && !joinOk) cur = sep;
    else if (joinOk && !sepOk) cur = join;
    else if (sepOk) cur = sep; // both exist: prefer a real subdirectory boundary
    else cur = sep; // neither exists yet (deeper path): assume separator
  }
  return cur;
}

function naiveDecode(dirName: string): string {
  return dirName.replace(/^-/, "/").replace(/-/g, "/");
}

function projectLabel(absPath: string, home: string): string {
  if (absPath === home) return "~ (home)";
  const base = path.basename(absPath);
  return base || absPath;
}
