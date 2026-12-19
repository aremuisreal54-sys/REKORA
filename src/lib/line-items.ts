import { formatKoboAsNaira, parseNairaInputToKobo } from "./money";

export interface SaleLineItemInput {
  name: string;
  quantity: number;
  unitPriceRaw: string;
}

export interface SaleLineItem {
  name: string;
  quantity: number;
  unitPriceKobo: number;
  subtotalKobo: number;
}

/**
 * Validates and computes whole-kobo totals for optional multi-item sales (T5).
 */
export function evaluateLineItems(items: readonly SaleLineItemInput[]): {
  ok: true;
  items: SaleLineItem[];
  totalKobo: number;
  description: string;
} | {
  ok: false;
  error: string;
} {
  if (items.length === 0) {
    return { ok: false, error: "Add at least one item or switch to simple entry." };
  }

  const parsed: SaleLineItem[] = [];
  let totalKobo = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const name = item.name.trim();
    if (!name) {
      return { ok: false, error: `Please enter a name for item ${i + 1}.` };
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      return { ok: false, error: `Quantity for "${name}" must be at least 1.` };
    }
    const unitPriceKobo = parseNairaInputToKobo(item.unitPriceRaw);
    if (unitPriceKobo === null || unitPriceKobo <= 0) {
      return {
        ok: false,
        error: `Please enter a valid price for "${name}" (e.g. 15000 or 15k).`,
      };
    }

    const subtotalKobo = item.quantity * unitPriceKobo;
    totalKobo += subtotalKobo;
    parsed.push({
      name,
      quantity: item.quantity,
      unitPriceKobo,
      subtotalKobo,
    });
  }

  const description = parsed
    .map((item) => `${item.quantity}x ${item.name} (${formatKoboAsNaira(item.subtotalKobo)})`)
    .join(", ");

  return {
    ok: true,
    items: parsed,
    totalKobo,
    description,
  };
}

/**
 * Parses a T5-formatted summary description back into structured items for display on /sales/[id].
 * Returns null for normal free-text descriptions (e.g. "Three shirts").
 */
export function parseLineItemsFromDescription(
  description: string
): Array<{ quantity: number; name: string; subtotalText: string }> | null {
  const parsed: Array<{ quantity: number; name: string; subtotalText: string }> = [];
  const itemRe = /(\d+)x\s+(.+?)\s+\((₦[\d,]+(?:\.\d{2})?)\)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = itemRe.exec(description)) !== null) {
    if (parsed.length === 0 && match.index !== 0) {
      return null;
    }
    if (parsed.length > 0 && description.slice(lastIndex, match.index) !== ", ") {
      return null;
    }

    parsed.push({
      quantity: Number(match[1]),
      name: match[2]!,
      subtotalText: match[3]!,
    });
    lastIndex = itemRe.lastIndex;
  }

  if (parsed.length === 0 || lastIndex !== description.length) {
    return null;
  }

  return parsed;
}
