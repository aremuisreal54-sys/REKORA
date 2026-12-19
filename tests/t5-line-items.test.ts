import { describe, expect, it } from "vitest";
import {
  evaluateLineItems,
  parseLineItemsFromDescription,
} from "@/lib/line-items";

describe("T5: optional multi-item sales", () => {
  it("calculates whole-kobo subtotals and a readable summary", () => {
    const result = evaluateLineItems([
      { name: " Ankara dress ", quantity: 2, unitPriceRaw: "15k" },
      { name: "Belt", quantity: 1, unitPriceRaw: "5,000" },
    ]);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.items).toEqual([
      {
        name: "Ankara dress",
        quantity: 2,
        unitPriceKobo: 1500000,
        subtotalKobo: 3000000,
      },
      {
        name: "Belt",
        quantity: 1,
        unitPriceKobo: 500000,
        subtotalKobo: 500000,
      },
    ]);
    expect(result.totalKobo).toBe(3500000);
    expect(result.description).toBe(
      "2x Ankara dress (₦30,000), 1x Belt (₦5,000)"
    );
  });

  it("rejects empty, invalid, or zero-value items", () => {
    expect(evaluateLineItems([]).ok).toBe(false);
    expect(
      evaluateLineItems([{ name: "", quantity: 1, unitPriceRaw: "100" }]).ok
    ).toBe(false);
    expect(
      evaluateLineItems([{ name: "Dress", quantity: 0, unitPriceRaw: "100" }]).ok
    ).toBe(false);
    expect(
      evaluateLineItems([{ name: "Dress", quantity: 1, unitPriceRaw: "abc" }]).ok
    ).toBe(false);
  });

  it("parses the generated summary back for detail display", () => {
    const evaluated = evaluateLineItems([
      { name: "Shirt", quantity: 3, unitPriceRaw: "7k" },
      { name: "Scarf", quantity: 2, unitPriceRaw: "2500" },
    ]);
    expect(evaluated.ok).toBe(true);
    if (!evaluated.ok) return;

    expect(parseLineItemsFromDescription(evaluated.description)).toEqual([
      { quantity: 3, name: "Shirt", subtotalText: "₦21,000" },
      { quantity: 2, name: "Scarf", subtotalText: "₦5,000" },
    ]);
  });

  it("leaves ordinary free-text descriptions untouched", () => {
    expect(parseLineItemsFromDescription("Three shirts")).toBeNull();
    expect(
      parseLineItemsFromDescription("2x Shirt (₦10,000) and a bag")
    ).toBeNull();
  });
});
