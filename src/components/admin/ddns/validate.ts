// Client-side checks that mirror the server's record and settings validation,
// so mistakes show next to the field before a request. The server remains
// authoritative. Values are translation keys.

export type RecordDraft = {
  record_name: string;
  record_type: "A" | "AAAA";
  zone_id: string;
  source_node: string[];
  ttl: number;
  proxied: boolean;
  comment: string;
  api_token: string;
  clear_api_token: boolean;
};

export type DraftErrors = Partial<Record<"record_name" | "zone_id" | "source_node" | "comment" | "api_token" | "ttl", string>>;

const labelPattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function normalizeRecordName(raw: string): string {
  return raw.trim().replace(/\.$/, "").toLowerCase();
}

function nameError(raw: string): string | undefined {
  const name = normalizeRecordName(raw);
  if (!name) return "ddns.error_name_required";
  if (name.length > 253 || !name.includes(".")) return "ddns.error_name_incomplete";
  // Internationalized names are converted and checked by the server.
  if (/[\u0080-\uffff]/.test(name)) return undefined;
  const labels = name.split(".");
  const valid = labels.every((label, i) => (i === 0 && label === "*") || labelPattern.test(label));
  return valid ? undefined : "ddns.error_name_format";
}

export function tokenError(token: string): string | undefined {
  return token.length > 4096 || /[\r\n]/.test(token) || token.includes("\u0000") ? "ddns.error_token" : undefined;
}

export function validateRecord(draft: RecordDraft): DraftErrors {
  const errors: DraftErrors = {};
  const name = nameError(draft.record_name);
  if (name) errors.record_name = name;
  const zone = draft.zone_id.trim();
  if (zone && !/^[a-fA-F0-9]{32}$/.test(zone)) errors.zone_id = "ddns.error_zone";
  if (draft.source_node.length === 0) errors.source_node = "ddns.error_sources_required";
  else if (draft.source_node.length > 32) errors.source_node = "ddns.error_sources_limit";
  if (new TextEncoder().encode(draft.comment.trim()).length > 1000) errors.comment = "ddns.error_comment";
  const token = tokenError(draft.api_token.trim());
  if (token) errors.api_token = token;
  if (!draft.proxied && draft.ttl !== 1 && (draft.ttl < 60 || draft.ttl > 86400)) errors.ttl = "ddns.error_ttl";
  return errors;
}

export function intervalError(value: number): string | undefined {
  return Number.isInteger(value) && value >= 1 && value <= 1440 ? undefined : "ddns.error_interval";
}
