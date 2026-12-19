const rtf = new Intl.RelativeTimeFormat("en", { numeric: "always" });

export function getClientTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function getLocalTzAbbreviation(date = new Date(), timeZone?: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      ...(timeZone ? { timeZone } : {}),
      timeZoneName: "short",
    }).formatToParts(date);
    return parts.find((p) => p.type === "timeZoneName")?.value || timeZone || "local time";
  } catch {
    return timeZone || "local time";
  }
}

/**
 * Formats a date relative to `now`, e.g. "just now", "5 minutes ago", "2 hours ago", or "in 5 hours".
 */
export function formatRelativeTime(dateInput: string | number | Date, now = new Date()): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "—";

  const diffSec = Math.round((date.getTime() - now.getTime()) / 1000);
  const absSec = Math.abs(diffSec);

  if (absSec < 45) return diffSec <= 0 ? "just now" : "in under a minute";

  const sign = diffSec < 0 ? -1 : 1;
  const absMin = Math.round(absSec / 60);
  if (absMin < 60) return rtf.format(sign * Math.max(1, absMin), "minute");

  const absHr = Math.round(absSec / 3600);
  if (absHr < 24) return rtf.format(sign * absHr, "hour");

  const absDay = Math.round(absSec / 86400);
  if (absDay < 30) return rtf.format(sign * absDay, "day");

  const absMonth = Math.round(absDay / 30);
  if (absMonth < 12) return rtf.format(sign * Math.max(1, absMonth), "month");

  const absYear = Math.max(1, Math.round(absDay / 365));
  return rtf.format(sign * absYear, "year");
}

export function formatLocalDateTime(
  dateInput: string | number | Date,
  opts?: { timeZone?: string; includeYear?: boolean; includeTz?: boolean }
): string {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "—";

  const includeYear = opts?.includeYear ?? true;
  const includeTz = opts?.includeTz ?? true;
  try {
    return new Intl.DateTimeFormat("en-US", {
      ...(opts?.timeZone ? { timeZone: opts.timeZone } : {}),
      month: "short",
      day: "numeric",
      ...(includeYear ? { year: "numeric" } : {}),
      hour: "numeric",
      minute: "2-digit",
      ...(includeTz ? { timeZoneName: "short" } : {}),
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatCustomerTimestamp(
  dateInput: string | number | Date,
  now = new Date(),
  timeZone?: string
): { relative: string; localFull: string; tzLabel: string; display: string } {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return { relative: "—", localFull: "—", tzLabel: "local time", display: "—" };
  }

  const tzLabel = getLocalTzAbbreviation(date, timeZone);
  const relative = formatRelativeTime(date, now);
  const sameYear = date.getFullYear() === now.getFullYear();
  const localCompact = formatLocalDateTime(date, { timeZone, includeYear: !sameYear, includeTz: true });
  const localFull = `${formatLocalDateTime(date, { timeZone, includeYear: true, includeTz: true })} (your local time)`;
  const diffDays = Math.abs(now.getTime() - date.getTime()) / 86_400_000;

  return {
    relative,
    localFull,
    tzLabel,
    display: diffDays < 7 ? `${relative} · ${localCompact}` : localCompact,
  };
}

export function formatResetLabel(resetsAt?: string | null, timeZone?: string, now = new Date()): string {
  const target = resetsAt ? new Date(resetsAt) : null;
  const tzLabel = getLocalTzAbbreviation(target && !Number.isNaN(target.getTime()) ? target : now, timeZone);
  if (target && !Number.isNaN(target.getTime()) && target.getTime() > now.getTime()) {
    const rel = formatRelativeTime(target, now);
    return `Resets 12:00 AM ${tzLabel} (${rel}, local time)`;
  }
  return `Resets 12:00 AM ${tzLabel} (your local time)`;
}
