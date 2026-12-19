export const LAGOS_TIMEZONE = "Africa/Lagos";

/**
 * Returns today's calendar date (YYYY-MM-DD) in Africa/Lagos.
 */
export function getLagosTodayISO(now: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: LAGOS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}

/**
 * Checks whether a string is a valid YYYY-MM-DD calendar date.
 */
export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * A sale is overdue only when a due date exists and today (Lagos) is strictly after it.
 */
export function isDueDateOverdue(
  dueDate: string | null | undefined,
  todayLagos: string = getLagosTodayISO()
): boolean {
  if (!dueDate) {
    return false;
  }
  return todayLagos > dueDate;
}

/**
 * Formats an ISO calendar date for friendly display ("Today", "19 Dec 2026").
 */
export function formatCalendarDate(
  isoDate: string,
  todayLagos: string = getLagosTodayISO()
): string {
  if (!isValidISODate(isoDate)) {
    return isoDate;
  }
  if (isoDate === todayLagos) {
    return "Today";
  }

  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) {
    return isoDate;
  }
  const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: LAGOS_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(utcDate);
}
