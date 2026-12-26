import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  DEFAULT_DEMO_OWNER_ID,
  createDemoStore,
} from "@/lib/data/demo-store";
import {
  EVIDENCE_CLAIM_IN_FLIGHT_MS,
  EVIDENCE_CLAIM_TTL_MS,
} from "@/lib/ai/payment-draft";
import type { PaymentEvidenceInput } from "@/lib/types";

/** The local preview store must apply the same evidence rules as Supabase. */

let dir: string;
let store: ReturnType<typeof createDemoStore>;

const hash = (n: number) => n.toString(16).padStart(64, "0");
const evidence = (n: number): PaymentEvidenceInput => ({
  imageHash: hash(n),
  mimeType: "image/jpeg",
  extracted: {},
  reference: `REF-${n}`,
  direction: "received",
  provider: "OPay",
  amountKobo: 100000,
  paidOn: "2026-12-24",
});

beforeEach(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), "rekora-evidence-"));
  store = createDemoStore(path.join(dir, "db.json"));
  const created = await store.createSale(
    {
      customerName: "Ada",
      description: "Shoes",
      totalKobo: 500000,
      saleDate: "2026-12-20",
      firstPaymentKobo: 500000,
      firstPaymentMethod: "transfer",
      clientRequestId: "req-sale",
    },
    DEFAULT_DEMO_OWNER_ID
  );
  if (!created.ok) throw new Error(created.error);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("demo store: receipt evidence", () => {
  it("claims an unlinked row and only lists it once it is linked to a payment", async () => {
    const claim = await store.claimPaymentEvidence(
      evidence(1),
      "req-a",
      DEFAULT_DEMO_OWNER_ID
    );
    expect(claim.ok).toBe(true);
    if (!claim.ok) return;
    expect(claim.created).toBe(true);
    expect(await store.listPaymentEvidence(DEFAULT_DEMO_OWNER_ID)).toHaveLength(0);

    const linked = await store.linkPaymentEvidence(
      claim.data.id,
      { paymentId: "payment-1" },
      DEFAULT_DEMO_OWNER_ID
    );
    expect(linked.ok).toBe(true);
    expect(await store.listPaymentEvidence(DEFAULT_DEMO_OWNER_ID)).toHaveLength(1);
  });

  it("refuses a screenshot that was already recorded", async () => {
    const claim = await store.claimPaymentEvidence(evidence(1), "req-a", DEFAULT_DEMO_OWNER_ID);
    if (!claim.ok) throw new Error("claim failed");
    await store.linkPaymentEvidence(claim.data.id, { paymentId: "payment-1" }, DEFAULT_DEMO_OWNER_ID);

    const again = await store.claimPaymentEvidence(evidence(1), "req-b", DEFAULT_DEMO_OWNER_ID);
    expect(again.ok).toBe(false);
    if (again.ok) return;
    expect(again.code).toBe("DUPLICATE_WARNING");
  });

  it("blocks a claim held by another window, but takes over one it abandoned", async () => {
    await store.claimPaymentEvidence(evidence(1), "req-other", DEFAULT_DEMO_OWNER_ID);

    const blocked = await store.claimPaymentEvidence(evidence(1), "req-me", DEFAULT_DEMO_OWNER_ID);
    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;
    expect(blocked.error).toMatch(/another window/i);

    // Pretend the other window stalled long ago.
    const dbPath = path.join(dir, "db.json");
    const raw = JSON.parse(
      (await import("node:fs")).readFileSync(dbPath, "utf8")
    ) as { paymentEvidence: Array<{ updated_at: string }> };
    raw.paymentEvidence[0]!.updated_at = new Date(
      Date.now() - EVIDENCE_CLAIM_IN_FLIGHT_MS - 1000
    ).toISOString();
    (await import("node:fs")).writeFileSync(dbPath, JSON.stringify(raw));

    const takeover = await store.claimPaymentEvidence(evidence(1), "req-me", DEFAULT_DEMO_OWNER_ID);
    expect(takeover.ok).toBe(true);
    if (!takeover.ok) return;
    expect(takeover.created).toBe(false);
  });

  it("forgets abandoned claims older than 30 days on the next import", async () => {
    const stale = await store.claimPaymentEvidence(evidence(7), "req-old", DEFAULT_DEMO_OWNER_ID);
    if (!stale.ok) throw new Error("claim failed");
    const dbPath = path.join(dir, "db.json");
    const fs = await import("node:fs");
    const raw = JSON.parse(fs.readFileSync(dbPath, "utf8")) as {
      paymentEvidence: Array<{ created_at: string }>;
    };
    raw.paymentEvidence[0]!.created_at = new Date(
      Date.now() - EVIDENCE_CLAIM_TTL_MS - 1000
    ).toISOString();
    fs.writeFileSync(dbPath, JSON.stringify(raw));

    await store.claimPaymentEvidence(evidence(8), "req-new", DEFAULT_DEMO_OWNER_ID);

    const db = JSON.parse(fs.readFileSync(dbPath, "utf8")) as {
      paymentEvidence: Array<{ image_hash: string }>;
    };
    expect(db.paymentEvidence.map((row) => row.image_hash)).toEqual([hash(8)]);
  });

  it("deletes saved receipt details without touching the payment", async () => {
    const claim = await store.claimPaymentEvidence(evidence(1), "req-a", DEFAULT_DEMO_OWNER_ID);
    if (!claim.ok) throw new Error("claim failed");
    await store.linkPaymentEvidence(claim.data.id, { paymentId: "payment-1" }, DEFAULT_DEMO_OWNER_ID);

    expect(await store.deletePaymentEvidence(claim.data.id, DEFAULT_DEMO_OWNER_ID)).toBe(true);
    expect(await store.listPaymentEvidence(DEFAULT_DEMO_OWNER_ID)).toHaveLength(0);
    // The same screenshot can now be imported as a fresh draft.
    const fresh = await store.claimPaymentEvidence(evidence(1), "req-c", DEFAULT_DEMO_OWNER_ID);
    expect(fresh.ok && fresh.created).toBe(true);
  });

  it("keeps one owner's evidence invisible to another owner", async () => {
    const claim = await store.claimPaymentEvidence(evidence(1), "req-a", DEFAULT_DEMO_OWNER_ID);
    if (!claim.ok) throw new Error("claim failed");
    await store.linkPaymentEvidence(claim.data.id, { paymentId: "payment-1" }, DEFAULT_DEMO_OWNER_ID);

    expect(await store.listPaymentEvidence("someone-else")).toHaveLength(0);
    expect(
      await store.deletePaymentEvidence(claim.data.id, "someone-else")
    ).toBe(false);
    expect(await store.listPaymentEvidence(DEFAULT_DEMO_OWNER_ID)).toHaveLength(1);
  });
});
