import { describe, expect, it } from "vitest";
import {
  buildPaymentDraftQuestions,
  detectDuplicatePaymentEvidence,
  normalizePaymentExtraction,
  type PaymentExtraction,
} from "@/lib/ai/payment-draft";

describe("payment screenshot extraction", () => {
  it("normalizes a successful transfer receipt without assuming settlement", () => {
    const result = normalizePaymentExtraction(
      {
        direction: "received",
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
    ).toBe("This screenshot was already imported.");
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
