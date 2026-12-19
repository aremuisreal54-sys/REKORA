import { getLagosTodayISO } from "./dates";

export interface PilotLimits {
  maxCustomers: number | null;
  maxSalesPerMonth: number | null;
}

function parseLimit(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw.trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.floor(n);
}

/**
 * Soft limits for free pilot cost control (T6).
 * Defaults are generous and can be tightened via env vars.
 */
export function getPilotLimits(): PilotLimits {
  return {
    maxCustomers: parseLimit(process.env.REKORA_SOFT_LIMIT_MAX_CUSTOMERS) ?? 150,
    maxSalesPerMonth:
      parseLimit(process.env.REKORA_SOFT_LIMIT_MAX_SALES_PER_MONTH) ?? 500,
  };
}

export function getLagosMonthPrefix(dateIso = getLagosTodayISO()): string {
  return dateIso.slice(0, 7);
}

/**
 * Inclusive start and exclusive end for the Lagos calendar month containing dateIso.
 */
export function getLagosMonthRange(dateIso = getLagosTodayISO()): {
  start: string;
  endExclusive: string;
} {
  const prefix = getLagosMonthPrefix(dateIso);
  const [yearText, monthText] = prefix.split("-");
  const year = Number(yearText);
  const month = Number(monthText);
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
  return { start: `${prefix}-01`, endExclusive: `${next}-01` };
}

export function salesThisMonthMessage(limit: number): string {
  return `You’ve reached the free pilot limit of ${limit} sales this month. Contact support to keep recording new sales.`;
}

export function customersLimitMessage(limit: number): string {
  return `You’ve reached the free pilot limit of ${limit} customers. Contact support to add more customers.`;
}
