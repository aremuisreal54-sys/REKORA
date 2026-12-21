import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFakeSupabase, type Row } from "./helpers/fake-supabase";
import { getDashboardData } from "@/lib/data/repository";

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

const NAIRA = 1_000; // each open sale owes ₦1,000
const KOBO = NAIRA * 100;

function saleRow(i: number, overrides: Row = {}): Row {
  return {
    id: `sale-${i}`,
    status_flag: "active",
    total_kobo: KOBO,
    balance_kobo: KOBO,
    sale_date: "2026-12-15",
    customer_name: `Customer ${i}`,
    description: "Bag order",
    created_at: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
    ...overrides,
  };
}

describe("getDashboardData owed totals (Supabase mode)", () => {
  beforeEach(() => {
    fixture.failTable = null;
    fixture.tables = {
      businesses: [{ id: "biz-1", owner_id: "owner-1", name: "Ada Fabrics" }],
      sales_with_balance: [
        // Older noise that must never be counted.
        saleRow(-3, {
          id: "noise-paid",
          status_flag: "paid",
          balance_kobo: 0,
          created_at: "2026-10-01T00:00:00.000Z",
        }),
        saleRow(-2, {
          id: "noise-cancelled",
          status_flag: "cancelled",
          created_at: "2026-10-01T00:01:00.000Z",
        }),
        saleRow(-1, {
          id: "noise-settled",
          status_flag: "active",
          balance_kobo: 0,
          created_at: "2026-10-01T00:02:00.000Z",
        }),
        ...Array.from({ length: 60 }, (_, i) => saleRow(i)),
      ],
    };
  });

  it("sums every open sale in the database, not just the latest 50 (#1)", async () => {
    const dashboard = await getDashboardData();

    expect(dashboard.mode).toBe("supabase");
    expect(dashboard.authenticated).toBe(true);
    expect(dashboard.owingCount).toBe(60);
    expect(dashboard.totalOwedKobo).toBe(60 * KOBO);
    expect(dashboard.recentSales).toHaveLength(8);
  });
});
