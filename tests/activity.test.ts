import { describe, expect, it } from "vitest";
import {
  buildActivityFeed,
  countUnreadActivity,
  groupActivityByDay,
} from "@/lib/activity";
import type { Payment, SaleWithSummary } from "@/lib/types";

const TODAY = "2026-12-20";

function sale(overrides: Partial<SaleWithSummary> = {}): SaleWithSummary {
  return {
    id: "sale-1",
    business_id: "biz-1",
    customer_id: "cust-1",
    description: "Three shirts",
    total_kobo: 4500000,
    sale_date: TODAY,
    due_date: null,
    status_flag: "active",
    note: null,
    client_request_id: "req-1",
    created_at: `${TODAY}T09:00:00Z`,
    updated_at: `${TODAY}T09:00:00Z`,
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
    paid_on: TODAY,
    method: "transfer",
    note: null,
    kind: "payment",
    reversed: false,
    client_request_id: "preq-1",
    created_at: `${TODAY}T10:00:00Z`,
    updated_at: `${TODAY}T10:00:00Z`,
    ...overrides,
  };
}

describe("buildActivityFeed", () => {
  it("turns payments, sales and due dates into readable notifications", () => {
    const items = buildActivityFeed({
      todayLagos: TODAY,
      sales: [
        sale({ id: "sale-1" }),
        sale({
          id: "sale-overdue",
          customer_name: "Tunde Bakare",
          description: "Bag",
          due_date: "2026-12-18",
          balance_kobo: 500000,
          created_at: "2026-12-10T09:00:00Z",
          sale_date: "2026-12-10",
        }),
        sale({
          id: "sale-soon",
          customer_name: "Zainab Bello",
          description: "Sneakers",
          due_date: "2026-12-22",
          balance_kobo: 700000,
          created_at: "2026-12-12T09:00:00Z",
          sale_date: "2026-12-12",
        }),
      ],
      payments: [
        payment({ id: "pay-1" }),
        payment({
          id: "pay-reversed",
          amount_kobo: 99900,
          reversed: true,
        }),
        payment({
          id: "pay-old",
          paid_on: "2026-01-01",
          created_at: "2026-01-01T10:00:00Z",
        }),
      ],
    });

    const types = items.map((item) => item.type);
    expect(types).not.toContain("refund");
    // Active reminders sit at the top of Today, newest first.
    expect(items[0]?.type).toBe("due-soon");
    expect(items[1]?.type).toBe("overdue");
    expect(items[2]?.type).toBe("payment");
    expect(items[2]?.body).toBe("Ada Obi paid ₦30,000 · Transfer");
    expect(items[2]?.href).toBe("/sales/sale-1");

    const overdue = items.find((item) => item.type === "overdue");
    expect(overdue?.body).toBe(
      "Tunde Bakare still owes ₦5,000 · was due 18 Dec 2026 (2 days ago)"
    );

    const dueSoon = items.find((item) => item.type === "due-soon");
    expect(dueSoon?.body).toBe("Zainab Bello owes ₦7,000 · due 22 Dec 2026");

    // Payments older than the 30-day window are left out.
    expect(items.some((item) => item.id === "payment-pay-old")).toBe(false);
    // Reversed payments never notify.
    expect(items.some((item) => item.id === "payment-pay-reversed")).toBe(false);
  });

  it("skips cancelled sales and settled due reminders", () => {
    const items = buildActivityFeed({
      todayLagos: TODAY,
      sales: [
        sale({
          id: "cancelled",
          status_flag: "cancelled",
          due_date: "2026-12-01",
          balance_kobo: 0,
          status: "cancelled",
          sale_date: "2026-12-18",
          created_at: "2026-12-18T09:00:00Z",
        }),
        sale({
          id: "paid",
          due_date: "2026-12-22",
          balance_kobo: 0,
          status: "paid",
          sale_date: "2026-10-01",
          created_at: "2026-10-01T09:00:00Z",
        }),
      ],
      payments: [],
    });
    expect(items).toEqual([]);
  });
});

describe("groupActivityByDay", () => {
  it("labels Today, Yesterday and older dates", () => {
    const items = buildActivityFeed({
      todayLagos: TODAY,
      sales: [
        sale({ id: "s-today", sale_date: TODAY }),
        sale({
          id: "s-yesterday",
          sale_date: "2026-12-19",
          created_at: "2026-12-19T09:00:00Z",
        }),
        sale({
          id: "s-older",
          sale_date: "2026-12-15",
          created_at: "2026-12-15T09:00:00Z",
        }),
      ],
      payments: [],
    });
    const groups = groupActivityByDay(items, TODAY);
    expect(groups.map((g) => g.label)).toEqual([
      "Today",
      "Yesterday",
      "15 Dec 2026",
    ]);
  });

  it("counts unread items against seen ids", () => {
    expect(countUnreadActivity([{ id: "a" } as never, { id: "b" } as never], ["a"])).toBe(1);
  });
});
