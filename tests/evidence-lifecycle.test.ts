import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  makeFakeSupabase,
  type FakeSupabaseState,
  type Row,
} from "./helpers/fake-supabase";

// Supabase mode: the data layer must prove claim → save → link against the
// database path, not the demo store (AGENTS.md rule 3).
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://rekora-test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";

const OWNER = "owner-1";
const BUSINESS = "biz-1";
const DAY_MS = 24 * 60 * 60 * 1000;

const fixture = vi.hoisted(() => ({
  state: { tables: {} } as unknown as FakeSupabaseState,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => makeFakeSupabase(fixture.state),
}));

vi.mock("@/lib/monitoring", () => ({
  reportError: vi.fn(),
}));

import {
  listPaymentEvidence,
  recordPaymentWithEvidence,
} from "@/lib/data/repository";

const hash = (n: number) => n.toString(16).padStart(64, "0");

function sale(id: string, totalKobo: number): Row {
  return {
    id,
    business_id: BUSINESS,
    customer_id: "customer-1",
    customer_name: "Ada",
    customer_phone: null,
    description: "Bag order",
    total_kobo: totalKobo,
    sale_date: "2026-12-20",
    due_date: null,
    status_flag: "active",
    note: null,
    client_request_id: `req-${id}`,
    paid_kobo: 0,
    balance_kobo: totalKobo,
    status: "owing",
    created_at: "2026-12-20T00:00:00.000Z",
    updated_at: "2026-12-20T00:00:00.000Z",
  };
}

function seed(): FakeSupabaseState {
  return {
    authed: true,
    userId: OWNER,
    uniqueOn: { payment_evidence: ["business_id", "image_hash"] },
    tables: {
      businesses: [{ id: BUSINESS, owner_id: OWNER, name: "Ada Fabrics" }],
      sales_with_balance: [sale("sale-1", 5000000), sale("sale-2", 2000000)],
      payments: [],
      change_history: [],
      payment_evidence: [],
    },
  };
}

const evidence = (n: number, overrides: Row = {}) => ({
  imageHash: hash(n),
  mimeType: "image/jpeg" as const,
  extracted: { provider: "OPay" },
  reference: `REF-${n}`,
  direction: "received" as const,
  provider: "OPay",
  amountKobo: 2500000,
  paidOn: "2026-12-24",
  ...overrides,
});

const payment = (overrides: Row = {}) => ({
  saleId: "sale-1",
  amountKobo: 2500000,
  paidOn: "2026-12-24",
  method: "transfer" as const,
  clientRequestId: "req-a",
  ...overrides,
});

function unlinkedClaim(n: number, claimRequestId: string, ageMs: number): Row {
  const at = new Date(Date.now() - ageMs).toISOString();
  return {
    id: `claim-${n}`,
    business_id: BUSINESS,
    created_by: OWNER,
    image_hash: hash(n),
    mime_type: "image/jpeg",
    extracted: {},
    reference: null,
    direction: "received",
    provider: null,
    amount_kobo: null,
    paid_on: null,
    claim_request_id: claimRequestId,
    payment_id: null,
    created_at: at,
    updated_at: at,
  };
}

describe("recording a payment with receipt evidence (Supabase mode)", () => {
  let state: FakeSupabaseState;

  beforeEach(() => {
    state = seed();
    fixture.state = state;
  });

  it("claims, saves, then links the receipt to the payment it produced", async () => {
    const result = await recordPaymentWithEvidence({
      ...payment(),
      evidence: evidence(1),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.evidenceLinked).toBe(true);

    const payments = state.tables.payments!;
    expect(payments).toHaveLength(1);
    const [row] = state.tables.payment_evidence!;
    // The link must point at the PAYMENT, not at the sale.
    expect(row!.payment_id).toBe(payments[0]!.id);
    expect(row!.payment_id).not.toBe("sale-1");
    expect(row!.claim_request_id).toBeNull();
    expect(row).not.toHaveProperty("status");
    expect(await listPaymentEvidence()).toHaveLength(1);
  });

  it("keeps only the confirmed receipt fields, not the AI's full reading", async () => {
    const result = await recordPaymentWithEvidence({
      ...payment(),
      evidence: evidence(1, {
        extracted: {
          direction: "received",
          directionEvidence: "Credit alert",
          amountKobo: 2500000,
          paidOn: "2026-12-24",
          reference: "REF-1",
          provider: "OPay",
          status: "successful",
          // Read from the picture but never confirmed for storage.
          description: "Transfer from John Okafor",
          sender: "John Okafor",
          recipient: "Ada Fabrics",
          confidence: 0.9,
          unconfirmedFields: [],
          needsVerification: true,
          source: "gemini",
        },
      }),
    });

    expect(result.ok).toBe(true);
    const [row] = state.tables.payment_evidence!;
    expect(row!.extracted).toEqual({
      direction: "received",
      amountKobo: 2500000,
      paidOn: "2026-12-24",
      reference: "REF-1",
      provider: "OPay",
      status: "successful",
    });
  });

  it("leaves no evidence behind when the payment is rejected, then lets the owner retry", async () => {
    const rejected = await recordPaymentWithEvidence({
      ...payment({ amountKobo: 9000000 }), // more than the customer owes
      evidence: evidence(1),
    });

    expect(rejected.ok).toBe(false);
    if (rejected.ok) return;
    expect(rejected.code).toBe("VALIDATION_ERROR");
    expect(state.tables.payment_evidence).toHaveLength(0);
    expect(state.tables.payments).toHaveLength(0);

    const retried = await recordPaymentWithEvidence({
      ...payment(),
      evidence: evidence(1),
    });
    expect(retried.ok).toBe(true);
    expect(state.tables.payment_evidence).toHaveLength(1);
  });

  it("refuses the same screenshot a second time and saves no second payment", async () => {
    await recordPaymentWithEvidence({ ...payment(), evidence: evidence(1) });

    const again = await recordPaymentWithEvidence({
      ...payment({ clientRequestId: "req-b", amountKobo: 1000000 }),
      evidence: evidence(1),
    });

    expect(again.ok).toBe(false);
    if (again.ok) return;
    expect(again.code).toBe("DUPLICATE_WARNING");
    expect(again.error).toMatch(/already used to record a payment/i);
    expect(state.tables.payments).toHaveLength(1);
  });

  it("refuses the same reference and amount from a differently cropped screenshot", async () => {
    await recordPaymentWithEvidence({ ...payment(), evidence: evidence(1) });

    const again = await recordPaymentWithEvidence({
      ...payment({ clientRequestId: "req-b" }),
      evidence: evidence(2, { reference: "REF-1" }), // same ref + amount
    });

    expect(again.ok).toBe(false);
    if (again.ok) return;
    expect(again.code).toBe("DUPLICATE_WARNING");
    expect(again.error).toMatch(/reference and amount/i);
  });

  it("reports 'already recorded' on a retry after a lost response, without a second payment", async () => {
    await recordPaymentWithEvidence({ ...payment(), evidence: evidence(1) });

    const retry = await recordPaymentWithEvidence({
      ...payment(), // same clientRequestId
      evidence: evidence(1),
    });

    expect(retry.ok).toBe(false);
    if (retry.ok) return;
    expect(retry.code).toBe("DUPLICATE_WARNING");
    expect(state.tables.payments).toHaveLength(1);
  });

  it("blocks a screenshot that is being recorded in another window", async () => {
    state.tables.payment_evidence = [unlinkedClaim(1, "req-other-window", 30_000)];

    const result = await recordPaymentWithEvidence({
      ...payment(),
      evidence: evidence(1),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/another window/i);
    expect(state.tables.payments).toHaveLength(0);
  });

  it("takes over a claim another window abandoned", async () => {
    state.tables.payment_evidence = [unlinkedClaim(1, "req-crashed", 10 * 60_000)];

    const result = await recordPaymentWithEvidence({
      ...payment(),
      evidence: evidence(1),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.evidenceLinked).toBe(true);
    // Reused the abandoned row rather than leaving it behind.
    expect(state.tables.payment_evidence).toHaveLength(1);
    expect(state.tables.payment_evidence![0]!.id).toBe("claim-1");
  });

  it("cleans up abandoned claims older than 30 days on the next import", async () => {
    state.tables.payment_evidence = [
      unlinkedClaim(7, "req-old", 31 * DAY_MS),
      unlinkedClaim(8, "req-recent", 2 * DAY_MS),
    ];

    await recordPaymentWithEvidence({ ...payment(), evidence: evidence(1) });

    const hashes = state.tables.payment_evidence!.map((row) => row.image_hash);
    expect(hashes).not.toContain(hash(7)); // expired claim purged
    expect(hashes).toContain(hash(8)); // recent claim kept
    expect(hashes).toContain(hash(1)); // confirmed evidence kept
  });

  it("stops the save when the duplicate check cannot run (never skips it silently)", async () => {
    state.failTable = "payment_evidence";

    await expect(
      recordPaymentWithEvidence({ ...payment(), evidence: evidence(1) })
    ).rejects.toThrow(/payment_evidence/);
    expect(state.tables.payments).toHaveLength(0);
  });

  it("treats a unique-race on insert as 'in another window' rather than failing", async () => {
    state.failNextInsert = {
      table: "payment_evidence",
      code: "23505",
      message: "duplicate key value violates unique constraint",
    };

    const result = await recordPaymentWithEvidence({
      ...payment(),
      evidence: evidence(1),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("DUPLICATE_WARNING");
    expect(state.tables.payments).toHaveLength(0);
  });

  it("records money sent as a refund and links it to the refund payment", async () => {
    const nowIso = new Date().toISOString();
    state.tables.payments = [
      {
        id: "pay-first",
        business_id: BUSINESS,
        sale_id: "sale-1",
        amount_kobo: 5000000,
        paid_on: "2026-12-21",
        method: "transfer",
        note: null,
        kind: "payment",
        reversed: false,
        client_request_id: "req-sale-1:first",
        created_at: nowIso,
        updated_at: nowIso,
      },
    ] as Row[];

    const result = await recordPaymentWithEvidence({
      ...payment({
        amountKobo: 1000000,
        clientRequestId: "req-refund",
        kind: "refund",
      }),
      evidence: evidence(3, { direction: "sent", amountKobo: 1000000 }),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.evidenceLinked).toBe(true);
    const refund = state.tables.payments!.find((row) => row.kind === "refund");
    expect(state.tables.payment_evidence![0]!.payment_id).toBe(refund!.id);
    expect(state.tables.payment_evidence![0]!.direction).toBe("sent");
  });

  it("rejects a malformed fingerprint before touching the database", async () => {
    const result = await recordPaymentWithEvidence({
      ...payment(),
      evidence: evidence(1, { imageHash: "not-a-sha256" }),
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("VALIDATION_ERROR");
    expect(state.tables.payment_evidence).toHaveLength(0);
  });
});
