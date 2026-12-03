import type { RecordStatus, RecordType } from "./status.ts";
import type { RecordDraft } from "./validate.ts";

export type DDNSSettings = {
  enabled: boolean;
  interval: number;
  notify: boolean;
  api_token_set: boolean;
  running: boolean;
  next_run_at: string | null;
};

export type DDNSRecord = {
  id: string;
  record_name: string;
  record_type: RecordType;
  zone_id: string;
  source_node: string[];
  ttl: number;
  proxied: boolean;
  comment: string;
  api_token_set: boolean;
  last_ip: string;
  last_node: string;
  last_action: string;
  last_error: string;
  last_detail: string;
  last_checked_at: string | null;
  last_update_at: string | null;
  status: RecordStatus;
};

export type DDNSNode = { uuid: string; name: string; online: boolean; ipv4: string; ipv6: string };

export type DDNSLog = {
  id: number;
  time: string;
  record_name: string;
  record_type: string;
  action: string;
  success: boolean;
  detail: string;
  ip: string;
};

export type LogPage = { logs: DDNSLog[]; total: number; page: number; page_size: number; total_pages: number };
export type LogQuery = { record: string; action: string; page: number; pageSize: number };

export type SyncResult = {
  id: string;
  record_name: string;
  record_type: string;
  action: string;
  ip?: string;
  error?: string;
  detail: string;
};
export type SyncReport = { ok: boolean; total: number; changed: number; skipped: number; errors: number; records: SyncResult[] };

export type SettingsInput = {
  enabled: boolean;
  interval: number;
  notify: boolean;
  api_token?: string;
  clear_api_token: boolean;
};

export class DDNSRequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/admin/ddns/${path}`, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  let result: { status?: string; message?: string; data?: unknown } = {};
  try {
    result = await response.json();
  } catch {
    // A proxy error page or an empty body; fall back to the HTTP status.
  }
  if (!response.ok || result.status !== "success")
    throw new DDNSRequestError(result.message || `HTTP ${response.status}`, response.status);
  return result.data as T;
}

export const ddnsApi = {
  settings: (signal?: AbortSignal) => request<DDNSSettings>("settings", "GET", undefined, signal),
  saveSettings: (input: SettingsInput) => request<null>("settings", "PUT", input),
  records: (signal?: AbortSignal) => request<DDNSRecord[]>("records", "GET", undefined, signal),
  nodes: (signal?: AbortSignal) => request<DDNSNode[]>("nodes", "GET", undefined, signal),
  saveRecord: (id: string | null, draft: RecordDraft) =>
    request<DDNSRecord>(id ? `records/${encodeURIComponent(id)}` : "records", id ? "PUT" : "POST", {
      ...draft,
      record_name: draft.record_name.trim(),
      zone_id: draft.zone_id.trim(),
      comment: draft.comment.trim(),
      api_token: draft.api_token.trim() || undefined,
    }),
  deleteRecord: (id: string) => request<null>(`records/${encodeURIComponent(id)}`, "DELETE"),
  syncAll: () => request<SyncReport>("sync", "POST"),
  syncRecord: (id: string) =>
    request<{ record: DDNSRecord; result: SyncResult }>(`records/${encodeURIComponent(id)}/sync`, "POST"),
  logs: (query: LogQuery, signal?: AbortSignal) => {
    const params = new URLSearchParams({ page: String(query.page), page_size: String(query.pageSize) });
    if (query.record) params.set("record", query.record);
    if (query.action) params.set("action", query.action);
    return request<LogPage>(`logs?${params}`, "GET", undefined, signal);
  },
  clearLogs: () => request<null>("logs", "DELETE"),
};

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));
