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
    `rekora-rel-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
  );
  tempPaths.push(tempFile);
  return createDemoStore(tempFile);
}

describe("T3 reliability: idempotency, recovery, and all-or-nothing saves", () => {
  it("returns the original sale on duplicate clientRequestId without creating a second sale", async () => {
    const store = createTempStore();

    const first = await store.createSale(
      {
        customerName: "Bisi Ade",
        description: "Three shirts",
        totalKobo: 4500000,
        saleDate: "2026-12-19",
        firstPaymentKobo: 3000000,
        firstPaymentMethod: "transfer",
        clientRequestId: "req-dup-sale-1",
      },
      "owner-rel-1"
    );
    const second = await store.createSale(
      {
        customerName: "Bisi Ade",
        description: "Three shirts",
        totalKobo: 4500000,
        saleDate: "2026-12-19",
        firstPaymentKobo: 3000000,
        firstPaymentMethod: "transfer",
        clientRequestId: "req-dup-sale-1",
      },
      "owner-rel-1"
    );

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;

    expect(second.data.id).toBe(first.data.id);

    const dashboard = await store.getDashboardData("owner-rel-1");
    expect(dashboard.recentSales).toHaveLength(1);
    expect(dashboard.totalOwedKobo).toBe(1500000);

    // Request-ID recovery finds the committed sale
    const recovered = await store.findSaleByRequestId(
      "req-dup-sale-1",
      "owner-rel-1"
    );
    expect(recovered?.id).toBe(first.data.id);
  });

  it("deduplicates repeated payment submissions and supports payment request-ID recovery", async () => {
    const store = createTempStore();
    const created = await store.createSale(
      {
        customerName: "Kemi",
        description: "Lace dress",
        totalKobo: 5000000,
        saleDate: "2026-12-19",
        clientRequestId: "req-sale-2",
      },
      "owner-rel-2"
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const p1 = await store.addPayment(
      {
        saleId: created.data.id,
        amountKobo: 2000000,
        paidOn: "2026-12-19",
        method: "cash",
        clientRequestId: "req-pay-dup-1",
      },
      "owner-rel-2"
    );
    const p2 = await store.addPayment(
      {
        saleId: created.data.id,
        amountKobo: 2000000,
        paidOn: "2026-12-19",
        method: "cash",
        clientRequestId: "req-pay-dup-1",
      },
      "owner-rel-2"
    );

    expect(p1.ok).toBe(true);
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;

    expect(p2.data.paid_kobo).toBe(2000000);
    expect(p2.data.balance_kobo).toBe(3000000);

    const detail = await store.getSaleDetail(created.data.id, "owner-rel-2");
    expect(detail?.payments).toHaveLength(1);

    const recovered = await store.findPaymentByRequestId(
      created.data.id,
      "req-pay-dup-1",
      "owner-rel-2"
    );
    expect(recovered?.paid_kobo).toBe(2000000);
  });

  it("leaves no half-saved sale if the first payment fails validation", async () => {
    const store = createTempStore();

    const failed = await store.createSale(
      {
        customerName: "Sola",
        description: "Ankara bundle",
        totalKobo: 2000000,
        saleDate: "2026-12-19",
        firstPaymentKobo: 2500000, // exceeds total
        firstPaymentMethod: "transfer",
        clientRequestId: "req-atomic-fail",
      },
      "owner-rel-3"
    );

    expect(failed.ok).toBe(false);
    const dashboard = await store.getDashboardData("owner-rel-3");
    expect(dashboard.recentSales).toHaveLength(0);
  });

  it("warns on duplicate sale by customer name, total, and date, and reuses Walk-in customer", async () => {
    const store = createTempStore();

    const first = await store.createSale(
      {
        customerName: "",
        description: "Single shirt",
        totalKobo: 1500000,
        saleDate: "2026-12-19",
        clientRequestId: "req-walkin-1",
      },
      "owner-rel-4"
    );
    expect(first.ok).toBe(true);

    // Same walk-in customer, same total, same date -> duplicate warning
    const dupWarn = await store.createSale(
      {
        customerName: "Walk-in customer",
        description: "Another shirt",
        totalKobo: 1500000,
        saleDate: "2026-12-19",
        clientRequestId: "req-walkin-2",
      },
      "owner-rel-4"
    );
    expect(dupWarn.ok).toBe(false);
    if (!dupWarn.ok) {
      expect(dupWarn.code).toBe("DUPLICATE_WARNING");
    }

    // Confirmed duplicate saves and reuses the same Walk-in customer row
    const confirmed = await store.createSale(
      {
        customerName: "",
        description: "Another shirt",
        totalKobo: 1500000,
        saleDate: "2026-12-19",
        clientRequestId: "req-walkin-2",
        confirmDuplicate: true,
      },
      "owner-rel-4"
    );
    expect(confirmed.ok).toBe(true);

    const customers = await store.searchCustomers("", 10, "owner-rel-4");
    expect(customers).toHaveLength(1);
    expect(customers[0]?.name).toBe("Walk-in customer");
    expect(customers[0]?.sales_count).toBe(2);
  });
});
