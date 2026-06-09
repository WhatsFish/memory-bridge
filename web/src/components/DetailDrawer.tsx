import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import type { MemoryItem } from "../types";
import { useToast } from "./Toast";
import {
  agentShortLabel,
  formatBytes,
  relativeTime,
  renderMarkdown,
} from "../util";
import { AgentBadge, Button, Chip, Modal, Spinner } from "./ui";

function MetaRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2 text-xs">
      <span className="w-20 flex-none font-medium text-slate-400">{label}</span>
      <span className="min-w-0 break-words text-slate-700">{value}</span>
    </div>
  );
}

export function DetailDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [item, setItem] = useState<MemoryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"rendered" | "raw">("rendered");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    api
      .getMemory(id)
      .then((r) => {
        if (!alive) return;
        setItem(r.item);
        setDraft(r.item.body);
      })
      .catch((e) => {
        if (alive) setError((e as Error).message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const startEdit = () => {
    if (!item) return;
    setDraft(item.body);
    setEditing(true);
    setMode("rendered");
  };

  const save = async () => {
    if (!item) return;
    setSaving(true);
    try {
      const r = await api.updateMemory(item.id, draft);
      setItem(r.item);
      setDraft(r.item.body);
      setEditing(false);
      toast.success("Memory saved");
      onChanged();
    } catch (e) {
      toast.error("Save failed", (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const doDelete = async () => {
    if (!item) return;
    setDeleting(true);
    try {
      await api.deleteMemory(item.id);
      toast.success("Moved to trash", item.title);
      onChanged();
      onClose();
    } catch (e) {
      const msg = (e as Error).message;
      toast.error("Delete failed", msg);
      if (e instanceof ApiError) setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal open onClose={onClose} labelledBy="detail-title" size="xl">
      {loading ? (
        <div className="flex items-center justify-center p-16">
          <Spinner label="Loading memory…" />
        </div>
      ) : error || !item ? (
        <div className="p-10 text-center">
          <div className="text-sm font-medium text-slate-700">
            Couldn’t load this memory
          </div>
          <div className="mt-1 text-xs text-slate-500">{error}</div>
          <div className="mt-4">
            <Button onClick={onClose}>Close</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-3">
            <div className="min-w-0">
              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                <AgentBadge agent={item.agent} />
                <Chip tone={item.kind === "fact" ? "fact" : "instruction"}>
                  {item.kind}
                </Chip>
                {item.type ? <Chip tone="type">{item.type}</Chip> : null}
                {item.imported ? (
                  <Chip tone="imported">⤵ imported</Chip>
                ) : null}
              </div>
              <h2
                id="detail-title"
                className="truncate text-base font-semibold text-slate-900"
              >
                {item.title || "(untitled)"}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close detail"
              className="flex-none rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ✕
            </button>
          </div>

          <div className="scroll-thin flex-1 overflow-y-auto">
            <div className="grid gap-1.5 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
              <MetaRow
                label="Agent"
                value={agentShortLabel(item.agent)}
              />
              <MetaRow label="Format" value={item.format} />
              <MetaRow label="Scope" value={item.scope} />
              {item.project ? (
                <MetaRow label="Project" value={item.project} />
              ) : null}
              {item.type ? <MetaRow label="Type" value={item.type} /> : null}
              {item.tags.length ? (
                <MetaRow label="Tags" value={item.tags.join(", ")} />
              ) : null}
              <MetaRow
                label="Source"
                value={
                  <code className="break-all text-[11px]">
                    {item.sourcePath}
                  </code>
                }
              />
              <MetaRow
                label="Modified"
                value={`${relativeTime(item.mtimeMs)} · ${formatBytes(item.bytes)}`}
              />
              {item.imported ? (
                <MetaRow
                  label="Imported"
                  value={`from ${agentShortLabel(item.imported.fromAgent)} on ${new Date(item.imported.importedAt).toLocaleString()}`}
                />
              ) : null}
            </div>

            <div className="px-5 py-4">
              {editing ? (
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  spellCheck={false}
                  aria-label="Edit memory body"
                  className="scroll-thin h-[44vh] w-full resize-y rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs leading-relaxed outline-none focus:border-slate-500 focus:ring-1 focus:ring-slate-400"
                />
              ) : mode === "raw" ? (
                <pre className="scroll-thin max-h-[50vh] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100">
                  {item.raw}
                </pre>
              ) : (
                <div
                  className="prose-mb max-w-none"
                  // eslint-disable-next-line react/no-danger
                  dangerouslySetInnerHTML={{
                    __html: renderMarkdown(item.body),
                  }}
                />
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
            <div className="flex items-center gap-2">
              {!editing ? (
                <div className="inline-flex overflow-hidden rounded-md border border-slate-300">
                  <button
                    type="button"
                    onClick={() => setMode("rendered")}
                    className={`px-2.5 py-1 text-xs font-medium ${mode === "rendered" ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                  >
                    Rendered
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("raw")}
                    className={`px-2.5 py-1 text-xs font-medium ${mode === "raw" ? "bg-slate-800 text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}
                  >
                    Raw
                  </button>
                </div>
              ) : (
                <span className="text-xs text-slate-400">
                  Editing the {item.kind === "fact" ? "fact body" : "file"} ·
                  unsaved changes
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {editing ? (
                <>
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setEditing(false);
                      setDraft(item.body);
                    }}
                    disabled={saving}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    onClick={save}
                    disabled={saving || draft === item.body}
                  >
                    {saving ? "Saving…" : "Save"}
                  </Button>
                </>
              ) : (
                <>
                  {item.editable ? (
                    <Button variant="secondary" onClick={startEdit}>
                      Edit
                    </Button>
                  ) : null}
                  {item.deletable ? (
                    confirmDelete ? (
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">
                          Move to trash?
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDelete(false)}
                          disabled={deleting}
                        >
                          No
                        </Button>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={doDelete}
                          disabled={deleting}
                        >
                          {deleting ? "Deleting…" : "Yes, delete"}
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="danger"
                        onClick={() => setConfirmDelete(true)}
                      >
                        Delete
                      </Button>
                    )
                  ) : (
                    <span className="text-xs italic text-amber-600">
                      instruction file — edit, don’t delete
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}
