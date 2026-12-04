// Pure helpers for the node management page: tags, billing and search.

export type TagColor = (typeof TAG_COLORS)[number];
export type Tag = { text: string; color: TagColor | null };

/** Radix colours a tag may name with a trailing `<color>`. */
export const TAG_COLORS = [
  "ruby", "gray", "gold", "bronze", "brown", "yellow", "amber", "orange", "tomato", "red", "crimson", "pink", "plum",
  "purple", "violet", "iris", "indigo", "blue", "cyan", "teal", "jade", "green", "grass", "lime", "mint", "sky",
] as const;

/** The colours offered in the tag menu; any of TAG_COLORS is still accepted. */
export const TAG_PICKER_COLORS: TagColor[] = ["gray", "red", "orange", "amber", "green", "teal", "cyan", "blue", "iris", "violet", "pink", "brown"];

/** Parses the stored `a;b<green>` form. */
export function parseTags(value: string | null | undefined): Tag[] {
  return (value ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^(.*)<(\w+)>$/);
      const color = match?.[2].toLowerCase();
      if (match && TAG_COLORS.includes(color as TagColor)) return { text: match[1].trim(), color: color as TagColor };
      return { text: part, color: null };
    })
    .filter((tag) => tag.text !== "");
}

export function formatTags(tags: Tag[]): string {
  return tags.map((tag) => (tag.color ? `${tag.text}<${tag.color}>` : tag.text)).join(";");
}

/** The colour a tag is shown in: its own, or one picked by position as the public pages do. */
export function tagColor(tag: Tag, index: number): TagColor {
  return tag.color ?? TAG_COLORS[index % TAG_COLORS.length];
}

/** Splits typed text into tag texts; `;` and `,` separate tags. */
export function splitTagInput(value: string): string[] {
  return value
    .split(/[;,，；]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Adds tags whose text is not there yet, keeping the existing order. */
export function addTags(tags: Tag[], texts: string[]): Tag[] {
  const next = [...tags];
  for (const raw of texts) {
    const [parsed] = parseTags(raw);
    if (parsed && !next.some((tag) => tag.text === parsed.text)) next.push(parsed);
  }
  return next;
}

// Billing. The server keeps the meaning of these numbers; the form names them.

/** price 0 hides the billing badge, -1 shows "free". */
export type PriceMode = "hidden" | "free" | "paid";

export function priceMode(price: number): PriceMode {
  if (price === -1) return "free";
  if (price > 0) return "paid";
  return "hidden";
}

export const CYCLES = [
  { key: "monthly", days: 30, min: 27, max: 32 },
  { key: "quarterly", days: 92, min: 87, max: 95 },
  { key: "semi_annual", days: 184, min: 175, max: 185 },
  { key: "annual", days: 365, min: 360, max: 370 },
  { key: "biennial", days: 730, min: 720, max: 750 },
  { key: "triennial", days: 1095, min: 1080, max: 1150 },
  { key: "quinquennial", days: 1825, min: 1800, max: 1850 },
] as const;

/** "none": 0, a node whose billing was never set. */
export type CycleKey = (typeof CYCLES)[number]["key"] | "once" | "none" | "custom";

/** The named cycle a day count falls in, matching the renewal rules. */
export function cycleKey(days: number): CycleKey {
  if (days === -1) return "once";
  if (days === 0) return "none";
  return CYCLES.find((cycle) => days >= cycle.min && days <= cycle.max)?.key ?? "custom";
}

export function cycleDays(key: CycleKey, custom: number): number {
  if (key === "once") return -1;
  if (key === "none") return 0;
  if (key === "custom") return custom;
  return CYCLES.find((cycle) => cycle.key === key)!.days;
}

export const CURRENCIES = [
  { symbol: "¥", key: "cny" },
  { symbol: "$", key: "usd" },
  { symbol: "€", key: "eur" },
  { symbol: "£", key: "gbp" },
  { symbol: "HK$", key: "hkd" },
  { symbol: "NT$", key: "twd" },
  { symbol: "₽", key: "rub" },
  { symbol: "₣", key: "chf" },
  { symbol: "₹", key: "inr" },
  { symbol: "₫", key: "vnd" },
  { symbol: "฿", key: "thb" },
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export type Expiry =
  | { kind: "none" }
  | { kind: "long" }
  | { kind: "expired"; days: number }
  | { kind: "due"; days: number; tone: "red" | "orange" | "green" };

/** Expiry as the public pages show it: unset, long-term, expired or days left. */
export function expiryOf(expiredAt: string | null | undefined, now = Date.now()): Expiry {
  const time = expiredAt ? Date.parse(expiredAt) : NaN;
  if (!Number.isFinite(time) || new Date(time).getUTCFullYear() < 1970) return { kind: "none" };
  const days = Math.ceil((time - now) / DAY_MS);
  if (days <= 0) return { kind: "expired", days: -days };
  if (days > 36500) return { kind: "long" };
  return { kind: "due", days, tone: days <= 7 ? "red" : days <= 15 ? "orange" : "green" };
}

/** Whether the expiry needs attention: expired, or within 15 days. */
export function expiresSoon(expiredAt: string | null | undefined, now = Date.now()): boolean {
  const expiry = expiryOf(expiredAt, now);
  return expiry.kind === "expired" || (expiry.kind === "due" && expiry.tone !== "green");
}

/** The date stored for "long-term": far enough to count as long-term everywhere. */
export function longTermDate(now = new Date()): Date {
  const date = new Date(now);
  date.setFullYear(date.getFullYear() + 200);
  return date;
}

/** The stored value for "no expiry date". */
export const NO_EXPIRY = "0001-01-01 00:00:00";

// Search and filters.

export type SearchableNode = {
  name: string;
  ipv4?: string;
  ipv6?: string;
  group?: string;
  tags?: string;
  remark?: string;
  public_remark?: string;
  region?: string;
  os?: string;
};

/** Matches every word of the query against the node's name, addresses, group, tags and remarks. */
export function matchesSearch(node: SearchableNode, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = [
    node.name,
    node.ipv4,
    node.ipv6,
    node.group,
    parseTags(node.tags).map((tag) => tag.text).join(" "),
    node.remark,
    node.public_remark,
    node.region,
    node.os,
  ]
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
  return words.every((word) => haystack.includes(word));
}

/** Distinct non-empty groups in first-seen order. */
export function groupsOf(nodes: { group?: string }[]): string[] {
  const seen: string[] = [];
  for (const node of nodes) {
    const group = node.group?.trim();
    if (group && !seen.includes(group)) seen.push(group);
  }
  return seen;
}

/** Orders dotted numeric versions such as 1.2.10 and 1.2.9; other text sorts first. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => (/^\d+(\.\d+)*$/.test(v) ? v.split(".").map(Number) : null);
  const pa = parse(a.replace(/^v/, ""));
  const pb = parse(b.replace(/^v/, ""));
  if (!pa || !pb) return pa ? 1 : pb ? -1 : 0;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * The agent version most nodes run (the newer one on a tie), or "". Nodes
 * below it have not been upgraded yet; a stray newer build does not make
 * every other node look outdated.
 */
export function commonVersion(nodes: { version?: string }[]): string {
  const counts = new Map<string, number>();
  for (const node of nodes) if (node.version) counts.set(node.version, (counts.get(node.version) ?? 0) + 1);
  let best = "";
  for (const [version, count] of counts) {
    const top = counts.get(best) ?? 0;
    if (count > top || (count === top && compareVersions(version, best) > 0)) best = version;
  }
  return best;
}

/** A percentage clamped to 0–100, or null when the total is unknown. */
export function percent(used: number | undefined, total: number | undefined): number | null {
  if (!total || total <= 0 || used === undefined || !Number.isFinite(used)) return null;
  return Math.max(0, Math.min(100, (used / total) * 100));
}

/** Weights for the new order, as the order API expects: uuid → position. */
export function orderWeights(uuids: string[]): Record<string, number> {
  return Object.fromEntries(uuids.map((uuid, index) => [uuid, index]));
}

/** Moves the item at `from` to `to`. */
export function move<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
