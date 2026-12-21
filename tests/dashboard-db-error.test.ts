import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFakeSupabase, type Row } from "./helpers/fake-supabase";
import { getDashboardData, listOwing } from "@/lib/data/repository";

// Dummy Supabase env so the data layer takes the Supabase path in this test.
// The client itself is replaced by the fake below.
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://rekora-test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";

const fixture = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  failTable: null as string | null,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => makeFakeSupabase(fixture),
}));

const KOBO = 1_000 * 100;

function saleRow(i: number): Row {
  return {
    id: `sale-${i}`,
    status_flag: "active",
    total_kobo: KOBO,
    balance_kobo: KOBO,
    sale_date: "2026-12-15",
    customer_name: `Customer ${i}`,
    description: "Bag order",
    created_at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
  };
}

describe("Supabase read failures fail loudly (review #2)", () => {
  beforeEach(() => {
    fixture.failTable = null;
    fixture.tables = {
      businesses: [{ id: "biz-1", owner_id: "owner-1", name: "Ada Fabrics" }],
      sales_with_balance: [saleRow(0), saleRow(1)],
    };
  });

  it("rejects instead of showing ₦0 when the dashboard sales read fails", async () => {
    fixture.failTable = "sales_with_balance";

    await expect(getDashboardData()).rejects.toThrow(/permission denied/);
  });

  it("rejects instead of silently creating a business when the business lookup fails", async () => {
    fixture.failTable = "businesses";

    await expect(getDashboardData()).rejects.toThrow(/business/i);
  });

  it("rejects instead of returning an empty owing list when the owing read fails", async () => {
    fixture.failTable = "sales_with_balance";

    await expect(listOwing("biggest")).rejects.toThrow(/permission denied/);
  });
});
