import { formatCalendarDate, getLagosTodayISO } from "./dates";

export type DueTone = "overdue" | "soon" | "later" | "none";

export interface DueInfo {
  tone: DueTone;
  label: string;
  /** Positive when past the due date. */
  daysOverdue?: number;
  /** Positive when the due date is still ahead (0 = due today). */
  daysUntil?: number;
}

export function diffDaysISO(fromISO: string, toISO: string): number {
  const [fy, fm, fd] = fromISO.split("-").map(Number);
  const [ty, tm, td] = toISO.split("-").map(Number);
  const from = Date.UTC(fy!, (fm ?? 1) - 1, fd ?? 1);
  const to = Date.UTC(ty!, (tm ?? 1) - 1, td ?? 1);
  return Math.round((to - from) / 86_400_000);
}

/**
 * Xero-style due-date language: "Overdue by 5 days", "Due tomorrow",
 * "Due 30 Dec 2026" or "No due date".
 */
export function getDueInfo(
  dueDate: string | null | undefined,
  todayLagos: string = getLagosTodayISO()
): DueInfo {
  if (!dueDate) {
    return { tone: "none", label: "No due date" };
  }
  const delta = diffDaysISO(todayLagos, dueDate);
  if (delta < 0) {
    const daysOverdue = Math.abs(delta);
    return {
      tone: "overdue",
      daysOverdue,
      label: `Overdue by ${daysOverdue} ${daysOverdue === 1 ? "day" : "days"}`,
    };
  }
  if (delta === 0) {
    return { tone: "soon", daysUntil: 0, label: "Due today" };
  }
  if (delta === 1) {
    return { tone: "soon", daysUntil: 1, label: "Due tomorrow" };
  }
  if (delta <= 7) {
    return {
      tone: "soon",
      daysUntil: delta,
      label: `Due in ${delta} days`,
    };
  }
  return {
    tone: "later",
    daysUntil: delta,
    label: `Due ${formatCalendarDate(dueDate, todayLagos)}`,
  };
}
