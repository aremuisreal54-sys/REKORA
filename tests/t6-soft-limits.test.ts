import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_DEMO_OWNER_ID,
  createDemoStore,
} from "@/lib/data/demo-store";
import { getPilotLimits } from "@/lib/limits";

const tempPaths: string[] = [];
const envKeys = [
  "REKORA_SOFT_LIMIT_MAX_CUSTOMERS",
  "REKORA_SOFT_LIMIT_MAX_SALES_PER_MONTH",
] as const;
const originalEnv = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of envKeys) {
    originalEnv.set(key, process.env[key]);
  }
});

afterEach(async () => {
  for (const key of envKeys) {
    const value = originalEnv.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  originalEnv.clear();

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
    `rekora-t6-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
  );
  tempPaths.push(tempFile);
  return createDemoStore(tempFile);
}

describe("T6: soft limits per business", () => {
  it("blocks new sales once the monthly sales limit is reached", async () => {
    process.env.REKORA_SOFT_LIMIT_MAX_CUSTOMERS = "50";
    process.env.REKORA_SOFT_LIMIT_MAX_SALES_PER_MONTH = "1";
    expect(getPilotLimits().maxSalesPerMonth).toBe(1);

    const store = createTempStore();
    const ownerId = "owner-t6-sales";
    const input = {
      customerName: "T6 Customer",
      description: "One item",
      totalKobo: 100000,
      saleDate: "2027-01-05",
      clientRequestId: "t6-sale-1",
    };

    const first = await store.createSale(input, ownerId);
    expect(first.ok).toBe(true);

    const retry = await store.createSale(input, ownerId);
    expect(retry.ok).toBe(true);
    if (retry.ok && first.ok) {
      expect(retry.data.id).toBe(first.data.id);
    }

    const blocked = await store.createSale(
      {
        ...input,
        totalKobo: 200000,
        clientRequestId: "t6-sale-2",
      },
      ownerId
    );

    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe("LIMIT_REACHED");
      expect(blocked.error).toContain("1 sales this month");
    }
  });

  it("blocks new customers at the limit but still allows existing customers", async () => {
    process.env.REKORA_SOFT_LIMIT_MAX_CUSTOMERS = "3";
    process.env.REKORA_SOFT_LIMIT_MAX_SALES_PER_MONTH = "50";

    const store = createTempStore();
    const ownerId = DEFAULT_DEMO_OWNER_ID;

    const existing = await store.createSale(
      {
        customerId: "cust-ada-001",
        description: "Existing customer sale",
        totalKobo: 120000,
        saleDate: "2027-02-05",
        clientRequestId: "t6-existing-customer",
      },
      ownerId
    );
    expect(existing.ok).toBe(true);

    const blocked = await store.createSale(
      {
        customerName: "Brand New Customer",
        description: "New customer sale",
        totalKobo: 130000,
        saleDate: "2027-02-06",
        clientRequestId: "t6-new-customer",
      },
      ownerId
    );

    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe("LIMIT_REACHED");
      expect(blocked.error).toContain("3 customers");
    }

    const customers = await store.searchCustomers("", 8, ownerId);
    expect(customers).toHaveLength(3);
    expect(customers.map((customer) => customer.name)).not.toContain(
      "Brand New Customer"
    );
  });

  it("ignores invalid limit configuration and falls back to generous defaults", () => {
    process.env.REKORA_SOFT_LIMIT_MAX_CUSTOMERS = "not-a-number";
    process.env.REKORA_SOFT_LIMIT_MAX_SALES_PER_MONTH = "0";

    const limits = getPilotLimits();
    expect(limits.maxCustomers).toBe(150);
    expect(limits.maxSalesPerMonth).toBe(500);
  });
});
