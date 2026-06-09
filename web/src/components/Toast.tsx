import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";

export type ToastKind = "success" | "error" | "info";
export interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  detail?: string;
}

interface ToastContextValue {
  push: (kind: ToastKind, title: string, detail?: string) => void;
  success: (title: string, detail?: string) => void;
  error: (title: string, detail?: string) => void;
  info: (title: string, detail?: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within <ToastProvider>");
  return ctx;
}

const KIND_STYLE: Record<ToastKind, string> = {
  success: "border-l-emerald-500 bg-white",
  error: "border-l-red-500 bg-white",
  info: "border-l-sky-500 bg-white",
};
const KIND_ICON: Record<ToastKind, string> = {
  success: "✓",
  error: "✕",
  info: "i",
};
const KIND_ICON_STYLE: Record<ToastKind, string> = {
  success: "bg-emerald-100 text-emerald-700",
  error: "bg-red-100 text-red-700",
  info: "bg-sky-100 text-sky-700",
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const remove = useCallback((id: number) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const push = useCallback(
    (kind: ToastKind, title: string, detail?: string) => {
      const id = nextId.current++;
      setToasts((t) => [...t, { id, kind, title, detail }]);
      window.setTimeout(() => remove(id), kind === "error" ? 7000 : 4500);
    },
    [remove],
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      push,
      success: (title, detail) => push("success", title, detail),
      error: (title, detail) => push("error", title, detail),
      info: (title, detail) => push("info", title, detail),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-start gap-3 rounded-lg border border-slate-200 border-l-4 p-3 shadow-lg ${KIND_STYLE[t.kind]}`}
            role="status"
          >
            <span
              className={`mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full text-xs font-bold ${KIND_ICON_STYLE[t.kind]}`}
              aria-hidden
            >
              {KIND_ICON[t.kind]}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-slate-800">
                {t.title}
              </div>
              {t.detail ? (
                <div className="mt-0.5 break-words text-xs text-slate-500">
                  {t.detail}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => remove(t.id)}
              className="flex-none rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Dismiss notification"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
