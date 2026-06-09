import os from "node:os";
import path from "node:path";
import type { MbConfig } from "./types.js";
import { fileExists, listSubdirs, uniq } from "./util.js";

export interface ConfigOverrides {
  home?: string;
  claudeDir?: string;
  claudeUserMd?: string;
  copilotHome?: string;
  scanRoots?: string[];
  dataDir?: string;
  port?: number;
  host?: string;
}

const DEFAULT_PORT = 7766;

/**
 * Resolve runtime config from (in order of precedence) explicit overrides,
 * environment variables, then sensible defaults. Environment overrides make the
 * whole tool point at a fixtures directory for safe testing:
 *
 *   MEMORY_BRIDGE_HOME, MEMORY_BRIDGE_CLAUDE_DIR, MEMORY_BRIDGE_CLAUDE_USER_MD,
 *   MEMORY_BRIDGE_COPILOT_HOME, MEMORY_BRIDGE_SCAN_ROOTS (comma-separated),
 *   MEMORY_BRIDGE_DATA_DIR, MEMORY_BRIDGE_PORT, MEMORY_BRIDGE_HOST
 */
export function resolveConfig(overrides: ConfigOverrides = {}): MbConfig {
  const env = process.env;
  const home = overrides.home ?? env.MEMORY_BRIDGE_HOME ?? os.homedir();

  const claudeDir = overrides.claudeDir ?? env.MEMORY_BRIDGE_CLAUDE_DIR ?? path.join(home, ".claude");
  const claudeUserMd = overrides.claudeUserMd ?? env.MEMORY_BRIDGE_CLAUDE_USER_MD ?? path.join(home, "CLAUDE.md");
  const copilotHome =
    overrides.copilotHome ?? env.COPILOT_HOME ?? env.MEMORY_BRIDGE_COPILOT_HOME ?? path.join(home, ".copilot");

  const dataDir = overrides.dataDir ?? env.MEMORY_BRIDGE_DATA_DIR ?? path.join(home, ".local", "share", "memory-bridge");

  const port = overrides.port ?? (env.MEMORY_BRIDGE_PORT ? Number(env.MEMORY_BRIDGE_PORT) : DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port: ${String(port)} (expected an integer between 1 and 65535).`);
  }
  const host = overrides.host ?? env.MEMORY_BRIDGE_HOST ?? "127.0.0.1";

  const scanRoots = resolveScanRoots(home, overrides.scanRoots);

  return {
    home,
    claudeDir,
    claudeProjectsDir: path.join(claudeDir, "projects"),
    claudeUserMd,
    copilotHome,
    copilotGlobalInstructions: path.join(copilotHome, "copilot-instructions.md"),
    scanRoots,
    dataDir,
    trashDir: path.join(dataDir, "trash"),
    port,
    host,
  };
}

function resolveScanRoots(home: string, explicit?: string[]): string[] {
  if (explicit && explicit.length) return uniq(explicit.filter(fileExists));

  const envRoots = (process.env.MEMORY_BRIDGE_SCAN_ROOTS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const copilotDirs = (process.env.COPILOT_CUSTOM_INSTRUCTIONS_DIRS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const srcDir = path.join(home, "src");
  const candidates = [
    home,
    ...listSubdirs(srcDir),
    process.cwd(),
    ...envRoots,
    ...copilotDirs,
  ].map((p) => path.resolve(p));

  return uniq(candidates).filter(fileExists);
}
