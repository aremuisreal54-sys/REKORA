import { describe, expect, it } from "vitest";
import { formatKoboAsNaira, parseNairaInputToKobo } from "@/lib/money";
import { isDueDateOverdue } from "@/lib/dates";
import {
  OVERPAYMENT_ERROR,
  calculatePaidSoFarKobo,
  calculateSaleBalanceKobo,
  deriveSaleStatus,
  validateAddPaymentInput,
  validateCorrectSaleInput,
  validateCreateSaleInput,
} from "@/lib/calculations";
import type { Payment } from "@/lib/types";

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: "pay-1",
    business_id: "biz-1",
    sale_id: "sale-1",
    amount_kobo: 3000000,
    paid_on: "2026-12-19",
    method: "transfer",
    note: null,
    kind: "payment",
    reversed: false,
    client_request_id: "req-1",
    created_at: "2026-12-19T10:00:00Z",
    updated_at: "2026-12-19T10:00:00Z",
    ...overrides,
  };
}

describe("money helpers", () => {
  it("parses naira amounts and k shorthand into whole kobo", () => {
    expect(parseNairaInputToKobo("45000")).toBe(4500000);
    expect(parseNairaInputToKobo("₦45,000")).toBe(4500000);
    expect(parseNairaInputToKobo("45k")).toBe(4500000);
    expect(parseNairaInputToKobo("45.5K")).toBe(4550000);
    expect(parseNairaInputToKobo("0")).toBe(0);
    expect(parseNairaInputToKobo("abc")).toBeNull();
    expect(parseNairaInputToKobo("-500")).toBeNull();
  });

  it("formats kobo as naira with commas", () => {
    expect(formatKoboAsNaira(4500000)).toBe("₦45,000");
    expect(formatKoboAsNaira(1500000)).toBe("₦15,000");
    expect(formatKoboAsNaira(0)).toBe("₦0");
  });
});

describe("date and overdue rules", () => {
  it("marks overdue only when today in Lagos is strictly after due date", () => {
    expect(isDueDateOverdue(null, "2026-12-19")).toBe(false);
    expect(isDueDateOverdue("2026-12-19", "2026-12-19")).toBe(false);
    expect(isDueDateOverdue("2026-12-20", "2026-12-19")).toBe(false);
    expect(isDueDateOverdue("2026-12-18", "2026-12-19")).toBe(true);
  });
});

describe("sale balance and status calculations", () => {
  it("handles the PRD core example: ₦45,000 total, ₦30,000 paid -> ₦15,000 owing", () => {
    const payments = [makePayment({ amount_kobo: 3000000 })];
    const paid = calculatePaidSoFarKobo(payments);
    const balance = calculateSaleBalanceKobo(4500000, payments);
    const status = deriveSaleStatus(
      { status_flag: "active", due_date: null },
      balance,
      "2026-12-19"
    );

    expect(paid).toBe(3000000);
    expect(balance).toBe(1500000);
    expect(status).toBe("owing");
  });

  it("ignores reversed payments and subtracts refunds", () => {
    const payments = [
      makePayment({ id: "p1", amount_kobo: 3000000 }),
      makePayment({ id: "p2", amount_kobo: 1500000, reversed: true }),
      makePayment({ id: "p3", amount_kobo: 500000, kind: "refund" }),
    ];

    expect(calculatePaidSoFarKobo(payments)).toBe(2500000);
    expect(calculateSaleBalanceKobo(4500000, payments)).toBe(2000000);
  });

  it("derives paid, owing, overdue, and cancelled statuses accurately", () => {
    expect(
      deriveSaleStatus({ status_flag: "active", due_date: "2026-12-10" }, 0, "2026-12-19")
    ).toBe("paid");
    expect(
      deriveSaleStatus({ status_flag: "active", due_date: "2026-12-18" }, 500000, "2026-12-19")
    ).toBe("overdue");
    expect(
      deriveSaleStatus({ status_flag: "cancelled", due_date: "2026-12-18" }, 500000, "2026-12-19")
    ).toBe("cancelled");
  });
});

describe("business rule validation", () => {
  it("blocks overpayments with the PRD copy", () => {
    const error = validateAddPaymentInput(
      { total_kobo: 4500000, status_flag: "active" },
      [makePayment({ amount_kobo: 3000000 })],
      {
        saleId: "sale-1",
        amountKobo: 2000000,
        paidOn: "2026-12-19",
        method: "cash",
        clientRequestId: "req-2",
      }
    );

    expect(error).toBe(OVERPAYMENT_ERROR);
  });

  it("blocks payments on cancelled sales and refunds exceeding paid-so-far", () => {
    expect(
      validateAddPaymentInput(
        { total_kobo: 4500000, status_flag: "cancelled" },
        [],
        {
          saleId: "sale-1",
          amountKobo: 100000,
          paidOn: "2026-12-19",
          method: "cash",
          clientRequestId: "req-2",
        }
      )
    ).toMatch(/cancelled/i);

    expect(
      validateAddPaymentInput(
        { total_kobo: 4500000, status_flag: "active" },
        [makePayment({ amount_kobo: 1000000 })],
        {
          saleId: "sale-1",
          amountKobo: 1500000,
          paidOn: "2026-12-19",
          method: "transfer",
          kind: "refund",
          clientRequestId: "req-3",
        }
      )
    ).toMatch(/refund/i);
  });

  it("blocks due date before sale date and sale total below paid-so-far", () => {
    expect(
      validateCreateSaleInput({
        description: "Three shirts",
        totalKobo: 4500000,
        saleDate: "2026-12-19",
        dueDate: "2026-12-18",
        clientRequestId: "req-1",
      })
    ).toMatch(/before/i);

    expect(
      validateCorrectSaleInput([makePayment({ amount_kobo: 3000000 })], {
        saleId: "sale-1",
        description: "Three shirts",
        totalKobo: 2000000,
        saleDate: "2026-12-19",
      })
    ).toMatch(/reverse a payment/i);
  });
});
