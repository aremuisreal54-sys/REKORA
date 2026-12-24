import { describe, expect, it } from "vitest";
import {
  applyVoiceFollowUpAnswer,
  buildSaleDraftFromInterpretation,
  buildVoiceFollowUp,
  completeSaleDraft,
  interpretVoiceTextDeterministically,
  normalizeVoiceIntent,
  type VoiceDraft,
} from "@/lib/ai/voice-draft";
import { getLagosTodayISO } from "@/lib/dates";

const today = getLagosTodayISO();

describe("voice draft interpretation", () => {
  it("extracts a part-payment sale from natural speech", () => {
    const draft = interpretVoiceTextDeterministically(
      "I sold three shirts for forty-five thousand naira. The customer paid thirty thousand by transfer and owes me fifteen thousand.",
      today
    );

    expect(draft.intent).toBe("sale");
    expect(draft.itemDescription).toBe("shirts");
    expect(draft.quantity).toBe(3);
    expect(draft.totalKobo).toBe(4500000);
    expect(draft.amountPaidKobo).toBe(3000000);
    expect(draft.balanceKobo).toBe(1500000);
    expect(draft.paymentMethod).toBe("transfer");
    expect(completeSaleDraft(draft)).toBeNull();
  });

  it("recognises a fully paid sale", () => {
    const draft = interpretVoiceTextDeterministically(
      "Record a sale of two shoes for twenty thousand naira. The customer has paid everything.",
      today
    );

    expect(draft.intent).toBe("sale");
    expect(draft.itemDescription).toBe("shoes");
    expect(draft.quantity).toBe(2);
    expect(draft.totalKobo).toBe(2000000);
    expect(draft.amountPaidKobo).toBe(2000000);
    expect(draft.balanceKobo).toBe(0);
    expect(completeSaleDraft(draft)).toBeNull();
  });

  it("recognises a payment received against a customer balance", () => {
    const draft = interpretVoiceTextDeterministically(
      "John just paid me ten thousand naira for the outstanding balance on his previous order.",
      today
    );

    expect(draft.intent).toBe("payment_received");
    expect(draft.customerName).toBe("John");
    expect(draft.amountPaidKobo).toBe(1000000);
    expect(draft.totalKobo).toBeNull();
    expect(draft.paymentMethod).toBeNull();
  });

  it("recognises a deposit on a new order", () => {
    const draft = interpretVoiceTextDeterministically(
      "Mary paid a deposit of fifteen thousand naira for an order worth fifty thousand.",
      today
    );

    expect(draft.intent).toBe("sale");
    expect(draft.customerName).toBe("Mary");
    expect(draft.totalKobo).toBe(5000000);
    expect(draft.amountPaidKobo).toBe(1500000);
    expect(draft.balanceKobo).toBe(3500000);
    expect(completeSaleDraft(draft)).toMatch(/transfer or cash/i);
    expect(
      completeSaleDraft(applyVoiceFollowUpAnswer(draft, "bank transfer"))
    ).toBeNull();
  });

  it("never fabricates missing amounts and asks precise follow-ups", () => {
    const draft = interpretVoiceTextDeterministically(
      "I sold three shirts",
      today
    );

    expect(draft.totalKobo).toBeNull();
    expect(draft.amountPaidKobo).toBeNull();
    expect(buildVoiceFollowUp(draft, [])).toMatch(/how much|total/i);
  });

  it("asks about payment method when a part payment has no stated method", () => {
    const draft: VoiceDraft = {
      intent: "sale",
      itemDescription: "shirts",
      quantity: 3,
      totalKobo: 4500000,
      amountPaidKobo: 3000000,
      balanceKobo: 1500000,
      paymentMethod: null,
      customerName: null,
      saleDate: today,
      confidence: 0.8,
      notes: [],
    };

    expect(buildVoiceFollowUp(draft, [])).toMatch(/transfer or cash/i);
  });

  it("recomputes balance from total and paid, never trusting model arithmetic", () => {
    const draft = buildSaleDraftFromInterpretation(
      {
        intent: "sale",
        itemDescription: "3 shirts",
        quantity: 3,
        totalKobo: 4500000,
        amountPaidKobo: 3000000,
        balanceKobo: 99999999,
        paymentMethod: "transfer",
        customerName: "Ada",
        saleDate: today,
      },
      today
    );

    expect(draft.balanceKobo).toBe(1500000);
  });

  it("rejects overpayment and unsupported intents", () => {
    const overpaid = buildSaleDraftFromInterpretation(
      {
        intent: "sale",
        itemDescription: "shirts",
        totalKobo: 1000000,
        amountPaidKobo: 2000000,
        paymentMethod: "transfer",
      },
      today
    );
    expect(completeSaleDraft(overpaid)).toMatch(/more than/i);

    expect(normalizeVoiceIntent("refund")).toBe("unknown");
  });
});
