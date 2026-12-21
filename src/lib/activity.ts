import { formatCalendarDate, getLagosTodayISO, isDueDateOverdue } from "./dates";
import { formatKoboAsNaira } from "./money";
import { addDaysISO } from "./summary";
import type { Payment, PaymentMethod, SaleWithSummary } from "./types";

export type ActivityType =
  | "payment"
  | "refund"
  | "sale"
  | "overdue"
  | "due-soon";

export interface ActivityItem {
  id: string;
  type: ActivityType;
  title: string;
  body: string;
  /** Africa/Lagos calendar date used for day grouping (YYYY-MM-DD). */
  dateISO: string;
  /** Sorts newest first inside the feed. */
  sortKey: string;
  href: string;
  amountKobo?: number;
}

export interface ActivityGroup {
  key: string;
  label: string;
  items: ActivityItem[];
}

export function paymentMethodLabel(method: PaymentMethod): string {
  if (method === "transfer") return "Transfer";
  if (method === "cash") return "Cash";
  return "Other";
}

function timeOfDay(timestamp: string): string {
  const match = /T(\d{2}:\d{2}:\d{2})/.exec(timestamp);
  return match?.[1] ?? "12:00:00";
}

/**
 * Derives the Wave-style notification feed from records REKORA already has:
 * payments received, refunds, new sales, and due-date reminders.
 */
export function buildActivityFeed(input: {
  sales: readonly SaleWithSummary[];
  payments: readonly Payment[];
  todayLagos?: string;
  windowDays?: number;
}): ActivityItem[] {
  const today = input.todayLagos ?? getLagosTodayISO();
  const windowDays = input.windowDays ?? 30;
  const earliest = addDaysISO(today, -windowDays);

  const saleById = new Map<string, SaleWithSummary>();
  for (const sale of input.sales) {
    saleById.set(sale.id, sale);
  }

  const items: ActivityItem[] = [];

  for (const payment of input.payments) {
    if (payment.reversed) continue;
    if (payment.paid_on < earliest) continue;
    const sale = saleById.get(payment.sale_id);
    if (!sale) continue;
    const amount = formatKoboAsNaira(payment.amount_kobo);

    if (payment.kind === "refund") {
      items.push({
        id: `refund-${payment.id}`,
        type: "refund",
        title: "Refund recorded",
        body: `${sale.customer_name} · ${amount} refunded via ${paymentMethodLabel(
          payment.method
        ).toLowerCase()}`,
        dateISO: payment.paid_on,
        sortKey: `${payment.paid_on}T${timeOfDay(payment.created_at)}`,
        href: `/sales/${sale.id}`,
        amountKobo: -Number(payment.amount_kobo),
      });
    } else {
      items.push({
        id: `payment-${payment.id}`,
        type: "payment",
        title: "Payment received",
        body: `${sale.customer_name} paid ${amount} · ${paymentMethodLabel(
          payment.method
        )}`,
        dateISO: payment.paid_on,
        sortKey: `${payment.paid_on}T${timeOfDay(payment.created_at)}`,
        href: `/sales/${sale.id}`,
        amountKobo: Number(payment.amount_kobo),
      });
    }
  }

  for (const sale of input.sales) {
    if (sale.status_flag !== "active") continue;
    if (sale.sale_date < earliest) continue;
    items.push({
      id: `sale-${sale.id}`,
      type: "sale",
      title: "Sale recorded",
      body: `${sale.customer_name} · ${sale.description} · ${formatKoboAsNaira(
        sale.total_kobo
      )}`,
      dateISO: sale.sale_date,
      sortKey: `${sale.sale_date}T${timeOfDay(sale.created_at)}`,
      href: `/sales/${sale.id}`,
      amountKobo: Number(sale.total_kobo),
    });
  }

  const dueSoonLimit = addDaysISO(today, 7);
  for (const sale of input.sales) {
    if (sale.status_flag !== "active") continue;
    if (Number(sale.balance_kobo) <= 0) continue;

    if (isDueDateOverdue(sale.due_date, today)) {
      const due = sale.due_date as string;
      let days = 0;
      let cursor = addDaysISO(due, 1);
      while (cursor <= today && days < 999) {
        days += 1;
        cursor = addDaysISO(cursor, 1);
      }
      items.push({
        id: `overdue-${sale.id}`,
        type: "overdue",
        title: "Payment overdue",
        body: `${sale.customer_name} still owes ${formatKoboAsNaira(
          sale.balance_kobo
        )} · was due ${formatCalendarDate(due, today)} (${days} ${
          days === 1 ? "day" : "days"
        } ago)`,
        dateISO: today,
        sortKey: `${today}T23:59:58`,
        href: `/sales/${sale.id}`,
        amountKobo: Number(sale.balance_kobo),
      });
    } else if (sale.due_date && sale.due_date >= today && sale.due_date <= dueSoonLimit) {
      const dueLabel =
        sale.due_date === today
          ? "due today"
          : sale.due_date === addDaysISO(today, 1)
          ? "due tomorrow"
          : `due ${formatCalendarDate(sale.due_date, today)}`;
      items.push({
        id: `due-${sale.id}`,
        type: "due-soon",
        title: "Payment due soon",
        body: `${sale.customer_name} owes ${formatKoboAsNaira(
          sale.balance_kobo
        )} · ${dueLabel}`,
        dateISO: today,
        sortKey: `${today}T23:59:59`,
        href: `/sales/${sale.id}`,
        amountKobo: Number(sale.balance_kobo),
      });
    }
  }

  return items.sort(
    (a, b) => b.sortKey.localeCompare(a.sortKey) || a.id.localeCompare(b.id)
  );
}

/** Groups feed items under Today / Yesterday / friendly date labels. */
export function groupActivityByDay(
  items: readonly ActivityItem[],
  todayLagos: string = getLagosTodayISO()
): ActivityGroup[] {
  const yesterday = addDaysISO(todayLagos, -1);
  const groups: ActivityGroup[] = [];
  const byKey = new Map<string, ActivityGroup>();

  for (const item of items) {
    const group = byKey.get(item.dateISO);
    const label =
      item.dateISO === todayLagos
        ? "Today"
        : item.dateISO === yesterday
        ? "Yesterday"
        : formatCalendarDate(item.dateISO, todayLagos);
    if (group) {
      group.items.push(item);
    } else {
      const created: ActivityGroup = {
        key: item.dateISO,
        label,
        items: [item],
      };
      byKey.set(item.dateISO, created);
      groups.push(created);
    }
  }

  return groups;
}

export function countUnreadActivity(
  items: readonly ActivityItem[],
  seenIds: readonly string[]
): number {
  const seen = new Set(seenIds);
  return items.filter((item) => !seen.has(item.id)).length;
}
