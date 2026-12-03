// Time formatting for the DDNS page, following the interface language.

const MINUTE = 60_000;

/**
 * "3 minutes ago" within a day, otherwise a short date and time; null if never.
 * justNow replaces the formatter's wording for the current minute.
 */
export function formatRelative(value: string | null, lang: string, now = Date.now(), justNow?: string): string | null {
  if (!value) return null;
  const at = new Date(value).getTime();
  if (Number.isNaN(at)) return null;
  const minutes = Math.round((now - at) / MINUTE);
  if (minutes < 60 * 24 && minutes > -60) {
    const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
    if (Math.abs(minutes) < 1) return justNow ?? rtf.format(0, "minute");
    if (Math.abs(minutes) < 60) return rtf.format(-minutes, "minute");
    return rtf.format(-Math.round(minutes / 60), "hour");
  }
  return formatShort(value, lang, now);
}

/** Month, day and time, with the year only when it is not the current one. */
export function formatShort(value: string, lang: string, now = Date.now()): string {
  const date = new Date(value);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleString(lang, {
    year: sameYear ? undefined : "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatClock(value: string, lang: string): string {
  return new Date(value).toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });
}

/**
 * A future time: "in 4 minutes" within the hour, then the time of day, with the
 * date when it is not today. Null when it is less than a minute away or past.
 */
export function formatUntil(value: string, lang: string, now = Date.now()): string | null {
  const at = new Date(value).getTime();
  if (Number.isNaN(at)) return null;
  const minutes = Math.round((at - now) / MINUTE);
  if (minutes < 1) return null;
  if (minutes < 60) return new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(minutes, "minute");
  return new Date(at).toDateString() === new Date(now).toDateString() ? formatClock(value, lang) : formatShort(value, lang, now);
}

export function formatFull(value: string, lang: string): string {
  return new Date(value).toLocaleString(lang);
}
