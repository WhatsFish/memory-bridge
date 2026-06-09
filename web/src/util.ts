import { marked } from "marked";
import DOMPurify from "dompurify";
import type { AgentId } from "./types";

marked.setOptions({ gfm: true, breaks: false });

export function renderMarkdown(src: string): string {
  const html = marked.parse(src ?? "", { async: false }) as string;
  return DOMPurify.sanitize(html);
}

export function agentColorClass(agent: AgentId): string {
  return agent === "claude-code" ? "text-claude" : "text-copilot";
}

export function agentBadgeClass(agent: AgentId): string {
  return agent === "claude-code"
    ? "bg-claude/10 text-claude border-claude/30"
    : "bg-copilot/10 text-copilot border-copilot/40";
}

export function agentDotClass(agent: AgentId): string {
  return agent === "claude-code" ? "bg-claude" : "bg-copilot";
}

export function agentShortLabel(agent: AgentId): string {
  return agent === "claude-code" ? "Claude Code" : "Copilot CLI";
}

export function relativeTime(input: number | string): string {
  const ms = typeof input === "number" ? input : Date.parse(input);
  if (!Number.isFinite(ms)) return "";
  const diff = Date.now() - ms;
  const abs = Math.abs(diff);
  const sec = Math.round(abs / 1000);
  const min = Math.round(sec / 60);
  const hr = Math.round(min / 60);
  const day = Math.round(hr / 24);
  const suffix = diff >= 0 ? "ago" : "from now";
  if (sec < 45) return "just now";
  if (min < 60) return `${min}m ${suffix}`;
  if (hr < 24) return `${hr}h ${suffix}`;
  if (day < 30) return `${day}d ${suffix}`;
  const mo = Math.round(day / 30);
  if (mo < 12) return `${mo}mo ${suffix}`;
  return `${Math.round(mo / 12)}y ${suffix}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---- Simple line diff (common prefix/suffix, then mark removed/added) ----
export type DiffLine = {
  type: "context" | "add" | "remove" | "collapsed";
  text: string;
  count?: number;
};

export function lineDiff(
  before: string,
  after: string,
  contextLines = 3,
): DiffLine[] {
  const a = before.length ? before.split("\n") : [];
  const b = after.length ? after.split("\n") : [];

  // common prefix
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    start++;
  }
  // common suffix
  let endA = a.length;
  let endB = b.length;
  while (
    endA > start &&
    endB > start &&
    a[endA - 1] === b[endB - 1]
  ) {
    endA--;
    endB--;
  }

  const lines: DiffLine[] = [];

  const pushContextRun = (
    arr: string[],
    from: number,
    to: number,
    side: "head" | "tail",
  ) => {
    const len = to - from;
    if (len <= 0) return;
    if (len <= contextLines * 2) {
      for (let i = from; i < to; i++) {
        lines.push({ type: "context", text: arr[i] ?? "" });
      }
      return;
    }
    if (side === "head") {
      const hiddenEnd = to - contextLines;
      lines.push({ type: "collapsed", text: "", count: hiddenEnd - from });
      for (let i = hiddenEnd; i < to; i++) {
        lines.push({ type: "context", text: arr[i] ?? "" });
      }
    } else {
      for (let i = from; i < from + contextLines; i++) {
        lines.push({ type: "context", text: arr[i] ?? "" });
      }
      lines.push({
        type: "collapsed",
        text: "",
        count: to - (from + contextLines),
      });
    }
  };

  // leading context (tail of the common prefix)
  pushContextRun(a, 0, start, "head");

  for (let i = start; i < endA; i++) {
    lines.push({ type: "remove", text: a[i] ?? "" });
  }
  for (let i = start; i < endB; i++) {
    lines.push({ type: "add", text: b[i] ?? "" });
  }

  // trailing context (head of the common suffix)
  pushContextRun(a, endA, a.length, "tail");

  if (lines.length === 0) {
    lines.push({ type: "context", text: "(no changes)" });
  }
  return lines;
}
