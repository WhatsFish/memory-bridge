import type { AgentId } from "../types.js";
import type { Adapter } from "./types.js";
import { claudeAdapter } from "./claude.js";
import { copilotAdapter } from "./copilot.js";

export const adapters: Adapter[] = [claudeAdapter, copilotAdapter];

export function getAdapter(id: AgentId): Adapter {
  const a = adapters.find((x) => x.id === id);
  if (!a) throw new Error(`Unknown agent: ${id}`);
  return a;
}

export { claudeAdapter, copilotAdapter };
export type { Adapter } from "./types.js";
