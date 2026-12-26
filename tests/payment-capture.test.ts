import { describe, expect, it } from "vitest";
import {
  buildPaymentDraftQuestions,
  counterpartyForDirection,
  detectDuplicatePaymentEvidence,
  normalizePaymentExtraction,
  paymentEvidenceToExtraction,
  type PaymentExtraction,
} from "@/lib/ai/payment-draft";

describe("payment screenshot extraction", () => {
  it("only trusts a direction that the receipt's own words back up", () => {
    const read = (direction: string, directionEvidence: string | null) =>
      normalizePaymentExtraction(
        { direction, directionEvidence, amountKobo: 2500000 },
        "2026-12-24"
      ).direction;

    expect(read("sent", "Debit alert")).toBe("sent");
    expect(read("sent", "You sent")).toBe("sent");
    expect(read("received", "Credit alert")).toBe("received");
    expect(read("received", "You received")).toBe("received");

    // "Transfer successful" is equally a sent payment and a received one.
    expect(read("sent", "Transfer successful")).toBe("unknown");
    expect(read("sent", null)).toBe("unknown");
    expect(read("received", null)).toBe("unknown");
    // Words for both sides, or none: not the reader's call.
    expect(read("sent", "Debit alert. Credit alert")).toBe("unknown");
    expect(read("sent", "Ref: OP-99887766")).toBe("unknown");
    // The words must match the direction the reader claimed.
    expect(read("sent", "You received")).toBe("unknown");
  });

  it("keeps the direction the owner confirmed on a stored receipt", () => {
    const stored = paymentEvidenceToExtraction({
      // The reader had guessed "received"; the owner saved it as money sent.
      extracted: { direction: "received", directionEvidence: "Credit alert", amountKobo: 2500000, provider: "OPay" },
      image_hash: "abc123",
      reference: "OP-1",
      amount_kobo: 2500000,
      direction: "sent",
    });
    expect(stored.direction).toBe("sent");
    expect(stored.imageHash).toBe("abc123");
  });

  it("keeps both parties of a plain transfer and does not claim a direction", () => {
    const result = normalizePaymentExtraction(
      {
        direction: "unknown",
        amountKobo: 2500000,
        sender: "John Okafor",
        recipient: "Ada Fabrics",
        status: "successful",
      },
      "2026-12-24"
    );

    expect(result.direction).toBe("unknown");
    expect(result.unconfirmedFields).toContain("direction");
    expect(result.sender).toBe("John Okafor");
    expect(result.recipient).toBe("Ada Fabrics");

    // The customer depends on which side of the receipt the owner is on.
    expect(counterpartyForDirection(result, "received")).toBe("John Okafor");
    expect(counterpartyForDirection(result, "sent")).toBe("Ada Fabrics");
  });

  it("falls back to whichever party the receipt names", () => {
    const result = normalizePaymentExtraction(
      { direction: "sent", amountKobo: 2500000, recipient: "Ada Fabrics" },
      "2026-12-24"
    );
    expect(counterpartyForDirection(result, "sent")).toBe("Ada Fabrics");
    expect(counterpartyForDirection(result, "received")).toBe("Ada Fabrics");
    expect(
      counterpartyForDirection(
        normalizePaymentExtraction({ amountKobo: 1000 }, "2026-12-24"),
        "received"
      )
    ).toBeNull();
  });

  it("asks the owner to settle an unclear direction rather than guessing", () => {
    const result = normalizePaymentExtraction(
      { direction: "unknown", amountKobo: 2500000, status: "successful" },
      "2026-12-24"
    );
    expect(buildPaymentDraftQuestions(result).join(" ")).toMatch(/received or sent/i);
  });
  it("normalizes a successful transfer receipt without assuming settlement", () => {
    const result = normalizePaymentExtraction(
      {
        direction: "received",
        directionEvidence: "Credit alert",
        amountKobo: 2500000,
        paidOn: "2026-12-24",
        reference: "REKORA-20261224-8891",
        counterparty: "John Okafor",
        description: "Transfer from John",
        provider: "OPay",
        status: "successful",
        confidence: 0.91,
      },
      "2026-12-24"
    );

    expect(result.amountKobo).toBe(2500000);
    expect(result.direction).toBe("received");
    expect(result.reference).toBe("REKORA-20261224-8891");
    expect(result.counterparty).toBe("John Okafor");
    expect(result.provider).toBe("OPay");
    expect(result.needsVerification).toBe(true);
    expect(buildPaymentDraftQuestions(result)).toEqual([]);
  });

  it("leaves unreadable fields null instead of inventing values", () => {
    const result = normalizePaymentExtraction(
      { direction: "unknown", amountKobo: null, status: "unknown" },
      "2026-12-24"
    );

    expect(result.amountKobo).toBeNull();
    expect(result.reference).toBeNull();
    expect(result.unconfirmedFields).toContain("amount");
    expect(buildPaymentDraftQuestions(result).join(" ")).toMatch(/amount/i);
  });

  it("flags pending and failed receipts explicitly", () => {
    const pending = normalizePaymentExtraction(
      { direction: "received", amountKobo: "₦25,000.00", status: "pending" },
      "2026-12-24"
    );
    const failed = normalizePaymentExtraction(
      { direction: "received", amountKobo: 2500000, status: "failed" },
      "2026-12-24"
    );

    expect(pending.status).toBe("pending");
    expect(failed.status).toBe("failed");
    expect(pending.amountKobo).toBe(2500000);
    expect(buildPaymentDraftQuestions(failed).join(" ")).toMatch(/failed/i);
  });

  it("rejects fake amounts and invalid dates", () => {
    const result = normalizePaymentExtraction(
      { amountKobo: "not a number", paidOn: "yesterday" },
      "2026-12-24"
    );
    expect(result.amountKobo).toBeNull();
    expect(result.paidOn).toBeNull();
  });
});

describe("duplicate payment evidence detection", () => {
  const existing: PaymentExtraction[] = [
    {
      direction: "received",
      amountKobo: 2500000,
      paidOn: "2026-12-24",
      reference: "TXN-8891",
      sender: "John",
      recipient: null,
      counterparty: "John",
      description: null,
      provider: "OPay",
      status: "successful",
      confidence: 0.9,
      unconfirmedFields: [],
      needsVerification: true,
      source: "gemini",
      imageHash: "abc123",
    },
  ];

  it("detects the same screenshot hash", () => {
    expect(
      detectDuplicatePaymentEvidence(
        { ...existing[0]!, imageHash: "abc123", reference: "OTHER" },
        existing
      )
    ).toBe(
      "This screenshot was already used to record a payment."
    );
  });

  it("detects the same payment reference and amount", () => {
    expect(
      detectDuplicatePaymentEvidence(
        { ...existing[0]!, imageHash: "new-hash" },
        existing
      )
    ).toMatch(/already/i);
  });

  it("allows distinct payments with different references", () => {
    expect(
      detectDuplicatePaymentEvidence(
        { ...existing[0]!, imageHash: "new-hash", reference: "TXN-9900" },
        existing
      )
    ).toBeNull();
  });
});
