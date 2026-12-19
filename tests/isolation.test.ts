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

describe("multi-owner data isolation (Phase 1 & 2)", () => {
  it("gives two separate owners empty, isolated businesses and blocks cross-owner access", async () => {
    const tempFile = path.join(
      os.tmpdir(),
      `rekora-isolation-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
    );
    tempPaths.push(tempFile);

    const store = createDemoStore(tempFile);

    const ownerA = await store.getDashboardData("owner-a");
    const ownerB = await store.getDashboardData("owner-b");

    expect(ownerA.business.id).not.toBe(ownerB.business.id);
    expect(ownerA.recentSales).toHaveLength(0);
    expect(ownerB.recentSales).toHaveLength(0);

    const createdA = await store.createSale(
      {
        customerName: "Chinedu",
        description: "Two pairs of sneakers",
        totalKobo: 6000000,
        saleDate: "2026-12-19",
        firstPaymentKobo: 2000000,
        firstPaymentMethod: "transfer",
        clientRequestId: "req-owner-a-1",
      },
      "owner-a"
    );

    expect(createdA.ok).toBe(true);
    if (!createdA.ok) return;

    // Owner A sees their sale; Owner B sees an empty account and cannot open Owner A's sale or customer
    const afterA = await store.getDashboardData("owner-a");
    const afterB = await store.getDashboardData("owner-b");

    expect(afterA.recentSales).toHaveLength(1);
    expect(afterA.totalOwedKobo).toBe(4000000);
    expect(afterB.recentSales).toHaveLength(0);
    expect(afterB.totalOwedKobo).toBe(0);

    expect(await store.getSaleDetail(createdA.data.id, "owner-b")).toBeNull();
    expect(
      await store.getCustomerDetail(createdA.data.customer_id, "owner-b")
    ).toBeNull();
  });
});
