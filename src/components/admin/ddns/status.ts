// Pure helpers shared by the DDNS page and its tests; keep this file free of
// React and app imports so Node can load it directly.

export type RecordType = "A" | "AAAA";
export type RecordStatus = "ok" | "updated" | "pending" | "no_source" | "error";
export type StatusColor = "green" | "blue" | "gray" | "amber" | "red";

// Most urgent first, which is also the order counts are shown in.
export const statusOrder: RecordStatus[] = ["error", "no_source", "pending", "updated", "ok"];

export const statusColor: Record<RecordStatus, StatusColor> = {
  error: "red",
  no_source: "amber",
  pending: "gray",
  updated: "blue",
  ok: "green",
};

export function countStatuses(records: { status: RecordStatus }[]) {
  const counts: Record<RecordStatus, number> = { error: 0, no_source: 0, pending: 0, updated: 0, ok: 0 };
  for (const record of records) counts[record.status] = (counts[record.status] ?? 0) + 1;
  return counts;
}

/** The latest time any record was checked, which is when DDNS last ran. */
export function lastRun(records: { last_checked_at: string | null }[]): string | null {
  let latest: string | null = null;
  for (const { last_checked_at: at } of records) {
    if (at && (!latest || new Date(at) > new Date(latest))) latest = at;
  }
  return latest;
}

function ipv4Octets(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  return octets.every((n) => n >= 0 && n <= 255) ? octets : null;
}

/**
 * Whether the server would publish this address for the record type. Mirrors
 * the server's check (public unicast only); the server remains authoritative.
 */
export function usableAddress(raw: string, type: RecordType): boolean {
  const ip = raw.trim();
  if (!ip || ip.includes("%")) return false;
  if (type === "A") {
    const o = ipv4Octets(ip);
    if (!o) return false;
    const [a, b] = o;
    return !(
      o.every((n) => n === 0) || o.every((n) => n === 255) ||
      a === 10 || a === 127 || (a >= 224 && a <= 239) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  // IPv4-mapped forms are rejected like the server does for AAAA records.
  if (!ip.includes(":") || ip.includes(".")) return false;
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return false;
  const head = lower.startsWith("::") ? 0 : parseInt(lower.split(":")[0], 16);
  if (Number.isNaN(head)) return false;
  return !(
    (head & 0xfe00) === 0xfc00 || // unique local
    (head & 0xffc0) === 0xfe80 || // link local
    (head & 0xff00) === 0xff00 // multicast
  );
}

export type DDNSNodeLike = { uuid: string; name: string; online: boolean; ipv4: string; ipv6: string };

export function nodeAddress(node: DDNSNodeLike, type: RecordType): string {
  return type === "AAAA" ? node.ipv6 : node.ipv4;
}

export type SourceIssue = { name: string; reason: "deleted" | "offline" | "no_address" };

/** Why each source node cannot supply an address right now, in source order. */
export function sourceIssues(
  record: { source_node: string[]; record_type: RecordType },
  nodes: DDNSNodeLike[],
): SourceIssue[] {
  const issues: SourceIssue[] = [];
  for (const id of record.source_node) {
    const node = nodes.find((n) => n.uuid === id);
    if (!node) issues.push({ name: id.slice(0, 8), reason: "deleted" });
    else if (!node.online) issues.push({ name: node.name, reason: "offline" });
    else if (!usableAddress(nodeAddress(node, record.record_type), record.record_type))
      issues.push({ name: node.name, reason: "no_address" });
  }
  return issues;
}
