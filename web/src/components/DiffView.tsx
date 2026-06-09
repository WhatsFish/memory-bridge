import { useMemo } from "react";
import type { DiffHunk } from "../types";
import { lineDiff } from "../util";

export function DiffView({ hunk }: { hunk: DiffHunk }) {
  const lines = useMemo(
    () => lineDiff(hunk.before, hunk.after),
    [hunk.before, hunk.after],
  );

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5">
        <span className="text-xs font-mono text-slate-500">file</span>
        <span className="truncate font-mono text-xs font-medium text-slate-700">
          {hunk.path}
        </span>
      </div>
      <div className="scroll-thin max-h-72 overflow-auto bg-white font-mono text-xs leading-relaxed">
        {lines.map((line, i) => {
          if (line.type === "collapsed") {
            return (
              <div
                key={i}
                className="select-none bg-slate-50 px-3 py-1 text-center text-[11px] italic text-slate-400"
              >
                … {line.count} unchanged line{line.count === 1 ? "" : "s"} …
              </div>
            );
          }
          const cfg =
            line.type === "add"
              ? { sign: "+", cls: "bg-emerald-50 text-emerald-800" }
              : line.type === "remove"
                ? { sign: "-", cls: "bg-red-50 text-red-800" }
                : { sign: " ", cls: "text-slate-500" };
          return (
            <div key={i} className={`flex ${cfg.cls}`}>
              <span className="w-5 flex-none select-none border-r border-slate-100 px-1 text-center opacity-60">
                {cfg.sign}
              </span>
              <span className="whitespace-pre-wrap break-words px-2 py-0.5">
                {line.text === "" ? " " : line.text}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
