import type {
  AgentsResponse,
  ApplyResponse,
  DeleteMemoryResponse,
  MemoriesQuery,
  MemoriesResponse,
  MemoryResponse,
  PreviewResponse,
  PutMemoryResponse,
  TargetsResponse,
  TrashListResponse,
  TrashMutationResponse,
} from "./types";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch (e) {
    throw new ApiError(
      `Network error: ${(e as Error).message}`,
      0,
    );
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const msg =
      data && typeof data === "object" && "error" in data
        ? String((data as { error: unknown }).error)
        : `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

function buildQuery(query: MemoriesQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

export const api = {
  getAgents: () => request<AgentsResponse>("/api/agents"),

  getMemories: (query: MemoriesQuery = {}) =>
    request<MemoriesResponse>(`/api/memories${buildQuery(query)}`),

  getMemory: (id: string) =>
    request<MemoryResponse>(`/api/memories/${encodeURIComponent(id)}`),

  updateMemory: (id: string, body: string) =>
    request<PutMemoryResponse>(`/api/memories/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ body }),
    }),

  deleteMemory: (id: string) =>
    request<DeleteMemoryResponse>(`/api/memories/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),

  getTargets: () => request<TargetsResponse>("/api/targets"),

  migratePreview: (itemIds: string[], targetId: string) =>
    request<PreviewResponse>("/api/migrate/preview", {
      method: "POST",
      body: JSON.stringify({ itemIds, targetId }),
    }),

  migrateApply: (itemIds: string[], targetId: string) =>
    request<ApplyResponse>("/api/migrate/apply", {
      method: "POST",
      body: JSON.stringify({ itemIds, targetId }),
    }),

  getTrash: () => request<TrashListResponse>("/api/trash"),

  restoreTrash: (id: string) =>
    request<TrashMutationResponse>(
      `/api/trash/${encodeURIComponent(id)}/restore`,
      { method: "POST" },
    ),

  purgeTrash: (id: string) =>
    request<TrashMutationResponse>(`/api/trash/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
};
