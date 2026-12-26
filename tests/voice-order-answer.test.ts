import { describe, expect, it } from "vitest";
import {
  buildVoiceFollowUp,
  matchCustomerName,
  pickOrderFromAnswer,
  type VoiceDraft,
} from "@/lib/ai/voice-draft";

const orders = [
  { id: "sale-shoes", customerName: "John", description: "Shoes" },
  { id: "sale-bags", customerName: "John", description: "Two bags" },
  { id: "sale-hat", customerName: "Mary", description: "Hat" },
];

describe("answering 'Which order?' by voice", () => {
  it("picks the single order the answer describes", () => {
    expect(pickOrderFromAnswer(orders, "the shoes one")).toEqual({ id: "sale-shoes" });
    expect(pickOrderFromAnswer(orders, "the bags")).toEqual({ id: "sale-bags" });
    expect(pickOrderFromAnswer(orders, "Mary's hat")).toEqual({ id: "sale-hat" });
  });

  it("never guesses when two orders match equally", () => {
    expect(pickOrderFromAnswer(orders, "John")).toBeNull();
    expect(pickOrderFromAnswer(orders, "the one")).toBeNull();
  });

  it("returns nothing for an answer that matches no order", () => {
    expect(pickOrderFromAnswer(orders, "I don't remember")).toBeNull();
    expect(pickOrderFromAnswer([], "shoes")).toBeNull();
    expect(pickOrderFromAnswer(orders, "")).toBeNull();
  });

  it("ignores case and punctuation", () => {
    expect(pickOrderFromAnswer(orders, "The SHOES, please!")).toEqual({ id: "sale-shoes" });
  });
});

describe("matching a spoken customer name to an order", () => {
  it("treats only a full name as a match REKORA may act on", () => {
    expect(matchCustomerName("john", "John")).toBe("exact");
    expect(matchCustomerName(" Ada ", "ada")).toBe("exact");
    expect(matchCustomerName("John", "John Okafor")).toBe("partial");
    // "Ada" is not "Adaeze": a near match must never be taken as the customer.
    expect(matchCustomerName("Ada", "Adaeze")).toBe("partial");
    expect(matchCustomerName("John", "Chiamaka Okafor")).toBe("none");
    expect(matchCustomerName("", "John")).toBe("none");
  });
});

describe("the order question for a spoken payment", () => {
  const paid = (overrides: Partial<VoiceDraft> = {}): VoiceDraft => ({
    intent: "payment_received",
    itemDescription: null,
    quantity: null,
    totalKobo: null,
    amountPaidKobo: 1000000,
    balanceKobo: null,
    paymentMethod: "transfer",
    customerName: "John",
    saleDate: "2026-12-26",
    confidence: 0.9,
    notes: [],
    ...overrides,
  });

  const open = [
    { customerName: "Chiamaka Okafor", description: "Bag order" },
    { customerName: "John", description: "Shoes" },
    { customerName: "John", description: "Caps" },
  ];

  it("says so, instead of guessing, when no order carries that name", () => {
    expect(buildVoiceFollowUp(paid(), [open[0]!])).toMatch(/couldn't find an open order/i);
  });

  it("asks which order when the name fits more than one", () => {
    expect(buildVoiceFollowUp(paid(), open)).toMatch(/which order/i);
  });

  it("never asks again once the owner has chosen the order", () => {
    // The owner picked Chiamaka's order for a payment they said came from
    // "John": that choice is final and the name is not re-queried.
    const chosen = paid({ linkedSaleId: "sale-1" });
    expect(buildVoiceFollowUp(chosen, [])).toBeNull();
    expect(buildVoiceFollowUp(chosen, open)).toBeNull();
    expect(
      buildVoiceFollowUp({ ...chosen, paymentMethod: null }, [])
    ).toMatch(/transfer or cash/i);
  });
});
