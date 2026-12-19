import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createDemoStore } from "@/lib/data/demo-store";

const tempPaths: string[] = [];

afterEach(async () => {
  while (tempPaths.length > 0) {
    const target = tempPaths.pop();
    if (target) {
      await fs.rm(target, { force: true });
    }
  }
});

function createTempStore() {
  const tempFile = path.join(
    os.tmpdir(),
    `rekora-t4-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
  );
  tempPaths.push(tempFile);
  return createDemoStore(tempFile);
}

describe("T4: cancelling paid sales, refunds, and reversals", () => {
  it("cancels a paid sale and records a full refund atomically", async () => {
    const store = createTempStore();
    const created = await store.createSale(
      {
        customerName: "Tolu",
        description: "Two pairs of heels",
        totalKobo: 4000000,
        saleDate: "2026-12-19",
        firstPaymentKobo: 4000000,
        firstPaymentMethod: "transfer",
        clientRequestId: "t4-sale-1",
      },
      "owner-t4-1"
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const cancelled = await store.cancelSale(
      {
        saleId: created.data.id,
        refundAmountKobo: 4000000,
        refundMethod: "transfer",
        refundDate: "2026-12-19",
        refundClientRequestId: "t4-cancel-refund-1",
      },
      "owner-t4-1"
    );

    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;

    expect(cancelled.data.status).toBe("cancelled");
    expect(cancelled.data.paid_kobo).toBe(0);

    const detail = await store.getSaleDetail(created.data.id, "owner-t4-1");
    expect(detail?.payments).toHaveLength(2);
    expect(detail?.payments.some((p) => p.kind === "refund")).toBe(true);
    expect(detail?.history[0]?.after_text).toContain("refunded");
  });

  it("allows cancelling a part-paid sale while leaving the deposit on record and drops it from Owing", async () => {
    const store = createTempStore();
    const created = await store.createSale(
      {
        customerName: "Ngozi",
        description: "Custom gown deposit",
        totalKobo: 6000000,
        saleDate: "2026-12-19",
        firstPaymentKobo: 2000000,
        firstPaymentMethod: "cash",
        clientRequestId: "t4-sale-2",
      },
      "owner-t4-2"
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const cancelled = await store.cancelSale(
      { saleId: created.data.id },
      "owner-t4-2"
    );
    expect(cancelled.ok).toBe(true);
    if (!cancelled.ok) return;

    expect(cancelled.data.status).toBe("cancelled");
    expect(cancelled.data.paid_kobo).toBe(2000000);
    expect(await store.listOwing("biggest", "owner-t4-2")).toHaveLength(0);

    const customer = await store.getCustomerDetail(
      created.data.customer_id,
      "owner-t4-2"
    );
    expect(customer?.customer.total_owed_kobo).toBe(0);

    // Owner can still record a refund later on a cancelled sale with paid money
    const lateRefund = await store.addPayment(
      {
        saleId: created.data.id,
        amountKobo: 1500000,
        paidOn: "2026-12-19",
        method: "transfer",
        kind: "refund",
        clientRequestId: "t4-late-refund",
      },
      "owner-t4-2"
    );
    expect(lateRefund.ok).toBe(true);
    if (!lateRefund.ok) return;
    expect(lateRefund.data.paid_kobo).toBe(500000);

    // Adding a normal payment on a cancelled sale remains blocked
    const blockedPayment = await store.addPayment(
      {
        saleId: created.data.id,
        amountKobo: 500000,
        paidOn: "2026-12-19",
        method: "cash",
        kind: "payment",
        clientRequestId: "t4-blocked-pay",
      },
      "owner-t4-2"
    );
    expect(blockedPayment.ok).toBe(false);
  });

  it("rejects cancellation if requested refund exceeds paid-so-far and preserves active sale", async () => {
    const store = createTempStore();
    const created = await store.createSale(
      {
        customerName: "Seyi",
        description: "Sneakers",
        totalKobo: 3000000,
        saleDate: "2026-12-19",
        firstPaymentKobo: 1000000,
        firstPaymentMethod: "transfer",
        clientRequestId: "t4-sale-3",
      },
      "owner-t4-3"
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const failedCancel = await store.cancelSale(
      {
        saleId: created.data.id,
        refundAmountKobo: 1500000,
        refundMethod: "transfer",
      },
      "owner-t4-3"
    );
    expect(failedCancel.ok).toBe(false);

    const detail = await store.getSaleDetail(created.data.id, "owner-t4-3");
    expect(detail?.status_flag).toBe("active");
    expect(detail?.paid_kobo).toBe(1000000);
  });

  it("re-derives status back to owing when a payment on a paid sale is reversed", async () => {
    const store = createTempStore();
    const created = await store.createSale(
      {
        customerName: "Dami",
        description: "Wristwatch",
        totalKobo: 2500000,
        saleDate: "2026-12-19",
        firstPaymentKobo: 2500000,
        firstPaymentMethod: "transfer",
        clientRequestId: "t4-sale-4",
      },
      "owner-t4-4"
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.status).toBe("paid");

    const detail = await store.getSaleDetail(created.data.id, "owner-t4-4");
    const paymentId = detail?.payments[0]?.id;
    expect(paymentId).toBeTruthy();
    if (!paymentId) return;

    const reversed = await store.reversePayment(paymentId, "owner-t4-4");
    expect(reversed.ok).toBe(true);
    if (!reversed.ok) return;

    expect(reversed.data.status).toBe("owing");
    expect(reversed.data.balance_kobo).toBe(2500000);
  });
});
