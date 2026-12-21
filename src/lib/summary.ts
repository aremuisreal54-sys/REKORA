import { getLagosTodayISO, isDueDateOverdue } from "./dates";
import { getLagosMonthRange } from "./limits";
import { formatKoboAsNaira } from "./money";
import type {
  CustomerWithSummary,
  Payment,
  PaymentMethod,
  SaleWithSummary,
} from "./types";

export type SummaryPeriod = "month" | "last-month" | "all";

export interface SummarySeriesPoint {
  label: string;
  salesKobo: number;
  collectedKobo: number;
}

export interface SummaryTopCustomer {
  customerId: string;
  name: string;
  salesKobo: number;
  salesCount: number;
  owedKobo: number;
}

export interface BusinessSummary {
  period: SummaryPeriod;
  periodLabel: string;
  rangeStart: string | null;
  rangeEndExclusive: string | null;
  salesKobo: number;
  salesCount: number;
  collectedKobo: number;
  refundsKobo: number;
  outstandingKobo: number;
  overdueKobo: number;
  overdueCount: number;
  openCount: number;
  customersCount: number;
  newCustomersCount: number;
  topCustomers: SummaryTopCustomer[];
  methodSplit: Array<{ method: PaymentMethod; totalKobo: number }>;
  series: SummarySeriesPoint[];
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const SHORT_MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function parseSummaryPeriod(raw: string | undefined): SummaryPeriod {
  if (raw === "last-month" || raw === "last") return "last-month";
  if (raw === "all") return "all";
  return "month";
}

/** Adds (or subtracts) whole days to a YYYY-MM-DD calendar date. */
export function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function monthPrefix(isoDate: string): string {
  return isoDate.slice(0, 7);
}

function monthRangeForPrefix(prefix: string): { start: string; endExclusive: string } {
  return getLagosMonthRange(`${prefix}-01`);
}

function previousMonthPrefix(prefix: string): string {
  const [y, m] = prefix.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 2, 1));
  return date.toISOString().slice(0, 7);
}

function daysInMonth(prefix: string): number {
  const [y, m] = prefix.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 0)).getUTCDate();
}

function monthLabel(prefix: string): string {
  const [y, m] = prefix.split("-").map(Number);
  return `${MONTH_NAMES[m! - 1]} ${y}`;
}

function shortMonthLabel(prefix: string): string {
  const [, m] = prefix.split("-").map(Number);
  return SHORT_MONTH_NAMES[m! - 1] ?? prefix;
}

function inRange(dateISO: string, start: string | null, endExclusive: string | null): boolean {
  if (start && dateISO < start) return false;
  if (endExclusive && dateISO >= endExclusive) return false;
  return true;
}

function lagosDateFromTimestamp(timestamp: string): string {
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) return timestamp.slice(0, 10);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(parsed);
}

function isOpenSale(sale: SaleWithSummary): boolean {
  return sale.status_flag === "active" && Number(sale.balance_kobo) > 0;
}

function netPaymentKobo(payment: Payment): number {
  if (payment.reversed) return 0;
  return payment.kind === "refund" ? -payment.amount_kobo : payment.amount_kobo;
}

function buildSeries(
  period: SummaryPeriod,
  periodPrefix: string | null,
  sales: readonly SaleWithSummary[],
  payments: readonly Payment[],
  todayLagos: string
): SummarySeriesPoint[] {
  if (period === "all") {
    const currentPrefix = monthPrefix(todayLagos);
    const prefixes: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const [y, m] = currentPrefix.split("-").map(Number);
      const date = new Date(Date.UTC(y!, m! - 1 - i, 1));
      prefixes.push(date.toISOString().slice(0, 7));
    }
    return prefixes.map((prefix) => {
      const { start, endExclusive } = monthRangeForPrefix(prefix);
      return {
        label: shortMonthLabel(prefix),
        salesKobo: sales
          .filter((s) => s.sale_date >= start && s.sale_date < endExclusive)
          .reduce((sum, s) => sum + Number(s.total_kobo), 0),
        collectedKobo: payments
          .filter((p) => p.paid_on >= start && p.paid_on < endExclusive)
          .reduce((sum, p) => sum + netPaymentKobo(p), 0),
      };
    });
  }

  const prefix = periodPrefix ?? monthPrefix(todayLagos);
  const totalDays = daysInMonth(prefix);
  const buckets: Array<{ from: number; to: number; label: string }> = [];
  for (let from = 1; from <= totalDays; from += 7) {
    const to = Math.min(from + 6, totalDays);
    buckets.push({ from, to, label: from === to ? `${from}` : `${from}–${to}` });
  }

  const dayOfMonth = (isoDate: string) => Number(isoDate.slice(8, 10));
  return buckets.map((bucket) => {
    const monthStart = `${prefix}-`;
    return {
      label: bucket.label,
      salesKobo: sales
        .filter((s) => {
          if (!s.sale_date.startsWith(monthStart)) return false;
          const day = dayOfMonth(s.sale_date);
          return day >= bucket.from && day <= bucket.to;
        })
        .reduce((sum, s) => sum + Number(s.total_kobo), 0),
      collectedKobo: payments
        .filter((p) => {
          if (!p.paid_on.startsWith(monthStart)) return false;
          const day = dayOfMonth(p.paid_on);
          return day >= bucket.from && day <= bucket.to;
        })
        .reduce((sum, p) => sum + netPaymentKobo(p), 0),
    };
  });
}

/**
 * Pure business summary used by both the demo store and Supabase mode.
 * Money is always whole kobo; periods use Africa/Lagos calendar dates.
 */
export function summarizeBusiness(input: {
  sales: readonly SaleWithSummary[];
  payments: readonly Payment[];
  customers: readonly CustomerWithSummary[];
  period: SummaryPeriod;
  todayLagos?: string;
}): BusinessSummary {
  const todayLagos = input.todayLagos ?? getLagosTodayISO();
  const { sales, payments, customers, period } = input;

  const currentPrefix = monthPrefix(todayLagos);
  let rangeStart: string | null = null;
  let rangeEndExclusive: string | null = null;
  let periodLabel: string;
  let periodPrefix: string | null = null;

  if (period === "all") {
    periodLabel = "All time";
  } else if (period === "last-month") {
    periodPrefix = previousMonthPrefix(currentPrefix);
    const range = monthRangeForPrefix(periodPrefix);
    rangeStart = range.start;
    rangeEndExclusive = range.endExclusive;
    periodLabel = monthLabel(periodPrefix);
  } else {
    periodPrefix = currentPrefix;
    const range = getLagosMonthRange(todayLagos);
    rangeStart = range.start;
    rangeEndExclusive = range.endExclusive;
    periodLabel = monthLabel(currentPrefix);
  }

  const activeSales = sales.filter((s) => s.status_flag === "active");
  const periodSales = activeSales.filter((s) =>
    inRange(s.sale_date, rangeStart, rangeEndExclusive)
  );
  const periodPayments = payments.filter((p) =>
    inRange(p.paid_on, rangeStart, rangeEndExclusive)
  );

  const salesKobo = periodSales.reduce((sum, s) => sum + Number(s.total_kobo), 0);
  const collectedKobo = periodPayments.reduce((sum, p) => sum + netPaymentKobo(p), 0);
  const refundsKobo = periodPayments
    .filter((p) => !p.reversed && p.kind === "refund")
    .reduce((sum, p) => sum + Number(p.amount_kobo), 0);

  const openSales = sales.filter(isOpenSale);
  const outstandingKobo = openSales.reduce((sum, s) => sum + Number(s.balance_kobo), 0);
  const overdueSales = openSales.filter((s) =>
    isDueDateOverdue(s.due_date, todayLagos)
  );
  const overdueKobo = overdueSales.reduce((sum, s) => sum + Number(s.balance_kobo), 0);

  const owedByCustomer = new Map<string, number>();
  for (const sale of openSales) {
    owedByCustomer.set(
      sale.customer_id,
      (owedByCustomer.get(sale.customer_id) ?? 0) + Number(sale.balance_kobo)
    );
  }

  const byCustomer = new Map<string, SummaryTopCustomer>();
  for (const sale of periodSales) {
    const existing = byCustomer.get(sale.customer_id);
    if (existing) {
      existing.salesKobo += Number(sale.total_kobo);
      existing.salesCount += 1;
    } else {
      byCustomer.set(sale.customer_id, {
        customerId: sale.customer_id,
        name: sale.customer_name,
        salesKobo: Number(sale.total_kobo),
        salesCount: 1,
        owedKobo: owedByCustomer.get(sale.customer_id) ?? 0,
      });
    }
  }
  const topCustomers = [...byCustomer.values()]
    .sort((a, b) => b.salesKobo - a.salesKobo || a.name.localeCompare(b.name))
    .slice(0, 5);

  const methodTotals: Record<PaymentMethod, number> = {
    transfer: 0,
    cash: 0,
    other: 0,
  };
  for (const payment of periodPayments) {
    if (payment.reversed || payment.kind !== "payment") continue;
    methodTotals[payment.method] += Number(payment.amount_kobo);
  }
  const methodSplit: Array<{ method: PaymentMethod; totalKobo: number }> = (
    ["transfer", "cash", "other"] as const
  ).map((method) => ({ method, totalKobo: methodTotals[method] }));

  const newCustomersCount = customers.filter((c) =>
    inRange(lagosDateFromTimestamp(c.created_at), rangeStart, rangeEndExclusive)
  ).length;

  return {
    period,
    periodLabel,
    rangeStart,
    rangeEndExclusive,
    salesKobo,
    salesCount: periodSales.length,
    collectedKobo,
    refundsKobo,
    outstandingKobo,
    overdueKobo,
    overdueCount: overdueSales.length,
    openCount: openSales.length,
    customersCount: customers.length,
    newCustomersCount,
    topCustomers,
    methodSplit,
    series: buildSeries(period, periodPrefix, activeSales, payments, todayLagos),
  };
}

/** Plain-language one-liner used on the summary header. */
export function summaryHeadline(summary: BusinessSummary): string {
  if (summary.salesCount === 0 && summary.collectedKobo === 0) {
    return `No sales recorded yet for ${summary.periodLabel.toLowerCase()}.`;
  }
  return `${formatKoboAsNaira(summary.salesKobo)} sold across ${
    summary.salesCount
  } ${summary.salesCount === 1 ? "sale" : "sales"} · ${formatKoboAsNaira(
    summary.collectedKobo
  )} collected.`;
}
