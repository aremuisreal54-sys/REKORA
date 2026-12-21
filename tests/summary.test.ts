import { describe, expect, it } from "vitest";
import {
  addDaysISO,
  parseSummaryPeriod,
  summarizeBusiness,
} from "@/lib/summary";
import type {
  CustomerWithSummary,
  Payment,
  SaleWithSummary,
} from "@/lib/types";

function sale(overrides: Partial<SaleWithSummary> = {}): SaleWithSummary {
  return {
    id: "sale-1",
    business_id: "biz-1",
    customer_id: "cust-1",
    description: "Three shirts",
    total_kobo: 4500000,
    sale_date: "2026-12-10",
    due_date: null,
    status_flag: "active",
    note: null,
    client_request_id: "req-1",
    created_at: "2026-12-10T10:00:00Z",
    updated_at: "2026-12-10T10:00:00Z",
    customer_name: "Ada Obi",
    customer_phone: null,
    paid_kobo: 3000000,
    balance_kobo: 1500000,
    status: "owing",
    ...overrides,
  };
}

function payment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: "pay-1",
    business_id: "biz-1",
    sale_id: "sale-1",
    amount_kobo: 3000000,
    paid_on: "2026-12-11",
    method: "transfer",
    note: null,
    kind: "payment",
    reversed: false,
    client_request_id: "preq-1",
    created_at: "2026-12-11T10:00:00Z",
    updated_at: "2026-12-11T10:00:00Z",
    ...overrides,
  };
}

function customer(overrides: Partial<CustomerWithSummary> = {}): CustomerWithSummary {
  return {
    id: "cust-1",
    business_id: "biz-1",
    name: "Ada Obi",
    phone: null,
    notes: null,
    archived: false,
    created_at: "2026-12-02T09:00:00Z",
    updated_at: "2026-12-02T09:00:00Z",
    total_owed_kobo: 0,
    sales_count: 1,
    open_sales_count: 0,
    last_activity_at: "2026-12-02T09:00:00Z",
    ...overrides,
  };
}

describe("summary date helpers", () => {
  it("adds and subtracts days across month and year boundaries", () => {
    expect(addDaysISO("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysISO("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDaysISO("2024-03-01", -1)).toBe("2024-02-29");
  });

  it("parses period query values with month as the default", () => {
    expect(parseSummaryPeriod(undefined)).toBe("month");
    expect(parseSummaryPeriod("last-month")).toBe("last-month");
    expect(parseSummaryPeriod("last")).toBe("last-month");
    expect(parseSummaryPeriod("all")).toBe("all");
    expect(parseSummaryPeriod("nonsense")).toBe("month");
  });
});

describe("summarizeBusiness", () => {
  const today = "2026-12-20";

  it("totals the current month, excluding cancelled sales and reversed payments", () => {
    const summary = summarizeBusiness({
      todayLagos: today,
      period: "month",
      sales: [
        sale(),
        sale({
          id: "sale-2",
          customer_id: "cust-2",
          customer_name: "Tunde Bakare",
          total_kobo: 1200000,
          sale_date: "2026-12-05",
          paid_kobo: 1200000,
          balance_kobo: 0,
          status: "paid",
        }),
        sale({
          id: "sale-cancelled",
          status_flag: "cancelled",
          total_kobo: 9900000,
          balance_kobo: 0,
          status: "cancelled",
        }),
        sale({
          id: "sale-old",
          total_kobo: 8000000,
          sale_date: "2026-11-28",
          balance_kobo: 8000000,
          paid_kobo: 0,
          status: "owing",
        }),
      ],
      payments: [
        payment(),
        payment({ id: "pay-2", amount_kobo: 1200000, paid_on: "2026-12-05" }),
        payment({
          id: "pay-reversed",
          amount_kobo: 500000,
          reversed: true,
          paid_on: "2026-12-06",
        }),
        payment({
          id: "pay-refund",
          amount_kobo: 500000,
          kind: "refund",
          paid_on: "2026-12-07",
        }),
        payment({ id: "pay-old", amount_kobo: 2000000, paid_on: "2026-11-29" }),
      ],
      customers: [
        customer(),
        customer({ id: "cust-2", name: "Tunde Bakare", created_at: "2026-11-01T09:00:00Z" }),
        customer({ id: "cust-3", name: "Zainab Bello", created_at: "2026-12-15T09:00:00Z" }),
      ],
    });

    expect(summary.periodLabel).toBe("December 2026");
    expect(summary.salesKobo).toBe(5700000);
    expect(summary.salesCount).toBe(2);
    expect(summary.collectedKobo).toBe(3700000);
    expect(summary.refundsKobo).toBe(500000);
    expect(summary.outstandingKobo).toBe(9500000);
    expect(summary.openCount).toBe(2);
    expect(summary.customersCount).toBe(3);
    expect(summary.newCustomersCount).toBe(2);
    expect(summary.topCustomers.map((c) => c.name)).toEqual([
      "Ada Obi",
      "Tunde Bakare",
    ]);
    expect(summary.topCustomers[0]?.owedKobo).toBe(9500000);
    expect(summary.methodSplit).toEqual([
      { method: "transfer", totalKobo: 4200000 },
      { method: "cash", totalKobo: 0 },
      { method: "other", totalKobo: 0 },
    ]);
    expect(summary.series.length).toBeGreaterThanOrEqual(4);
    expect(summary.series[1]).toEqual({
      label: "8–14",
      salesKobo: 4500000,
      collectedKobo: 3000000,
    });
  });

  it("counts overdue open sales separately", () => {
    const summary = summarizeBusiness({
      todayLagos: today,
      period: "month",
      sales: [
        sale({ id: "s1", due_date: "2026-12-18", balance_kobo: 1500000 }),
        sale({ id: "s2", due_date: "2026-12-25", balance_kobo: 500000 }),
        sale({ id: "s3", due_date: null, balance_kobo: 700000 }),
      ],
      payments: [],
      customers: [],
    });

    expect(summary.outstandingKobo).toBe(2700000);
    expect(summary.overdueKobo).toBe(1500000);
    expect(summary.overdueCount).toBe(1);
  });

  it("uses the previous month for last-month and a 6-month series for all time", () => {
    const base = {
      todayLagos: today,
      sales: [
        sale({ id: "s-nov", sale_date: "2026-11-14", total_kobo: 2000000 }),
        sale({ id: "s-dec", sale_date: "2026-12-14", total_kobo: 1000000 }),
      ],
      payments: [],
      customers: [],
    };

    const lastMonth = summarizeBusiness({ ...base, period: "last-month" });
    expect(lastMonth.periodLabel).toBe("November 2026");
    expect(lastMonth.salesKobo).toBe(2000000);
    expect(lastMonth.salesCount).toBe(1);

    const allTime = summarizeBusiness({ ...base, period: "all" });
    expect(allTime.periodLabel).toBe("All time");
    expect(allTime.salesKobo).toBe(3000000);
    expect(allTime.series.map((p) => p.label)).toEqual([
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ]);
    expect(allTime.series[4]?.salesKobo).toBe(2000000);
    expect(allTime.series[5]?.salesKobo).toBe(1000000);
  });
});
