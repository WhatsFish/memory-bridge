import React, { useEffect } from "react";
import type { AgentId, MemoryKind } from "../types";
import { agentBadgeClass, agentDotClass, agentShortLabel } from "../util";

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />
      {label ? <span>{label}</span> : null}
    </div>
  );
}

export function AgentBadge({
  agent,
  withDot = true,
}: {
  agent: AgentId;
  withDot?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${agentBadgeClass(agent)}`}
    >
      {withDot ? (
        <span className={`h-1.5 w-1.5 rounded-full ${agentDotClass(agent)}`} />
      ) : null}
      {agentShortLabel(agent)}
    </span>
  );
}

const KIND_STYLE: Record<MemoryKind, string> = {
  fact: "bg-indigo-50 text-indigo-700 border-indigo-200",
  instruction: "bg-amber-50 text-amber-700 border-amber-200",
};

export function Chip({
  children,
  tone = "slate",
  title,
}: {
  children: React.ReactNode;
  tone?: "slate" | "fact" | "instruction" | "type" | "imported";
  title?: string;
}) {
  let cls = "bg-slate-100 text-slate-600 border-slate-200";
  if (tone === "fact") cls = KIND_STYLE.fact;
  else if (tone === "instruction") cls = KIND_STYLE.instruction;
  else if (tone === "type") cls = "bg-slate-50 text-slate-600 border-slate-200";
  else if (tone === "imported")
    cls = "bg-violet-50 text-violet-700 border-violet-200";
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${cls}`}
    >
      {children}
    </span>
  );
}

export function Modal({
  open,
  onClose,
  children,
  labelledBy,
  size = "lg",
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  labelledBy?: string;
  size?: "md" | "lg" | "xl";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  const width =
    size === "xl" ? "max-w-5xl" : size === "md" ? "max-w-lg" : "max-w-3xl";
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
    >
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={onClose}
        aria-hidden
      />
      <div
        className={`relative z-10 flex max-h-[90vh] w-full ${width} flex-col overflow-hidden rounded-xl bg-white shadow-2xl`}
      >
        {children}
      </div>
    </div>
  );
}

export function Button({
  children,
  variant = "secondary",
  size = "md",
  className = "",
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
  size?: "sm" | "md";
}) {
  const base =
    "inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-1";
  const sizes = size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm";
  const variants: Record<string, string> = {
    primary:
      "bg-slate-900 text-white hover:bg-slate-700 focus-visible:ring-slate-500",
    secondary:
      "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 focus-visible:ring-slate-400",
    danger:
      "bg-red-600 text-white hover:bg-red-500 focus-visible:ring-red-400",
    ghost:
      "text-slate-600 hover:bg-slate-100 focus-visible:ring-slate-300",
  };
  return (
    <button
      className={`${base} ${sizes} ${variants[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
