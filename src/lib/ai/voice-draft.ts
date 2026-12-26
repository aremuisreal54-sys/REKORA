import { getLagosTodayISO, isValidISODate } from "@/lib/dates";
import { OVERPAYMENT_ERROR } from "@/lib/calculations";
import { parseNairaInputToKobo } from "@/lib/money";
import type { PaymentMethod } from "@/lib/types";

export interface VoiceOpenSale {
  customerName: string;
  description?: string;
  balanceKobo?: number;
}

export type VoiceIntent = "sale" | "payment_received" | "unknown";

export interface VoiceDraft {
  intent: VoiceIntent;
  itemDescription: string | null;
  quantity: number | null;
  totalKobo: number | null;
  amountPaidKobo: number | null;
  /** Always derived from totalKobo - amountPaidKobo, never from AI arithmetic. */
  balanceKobo: number | null;
  paymentMethod: PaymentMethod | null;
  customerName: string | null;
  saleDate: string;
  confidence: number;
  notes: string[];
  /** Source of the interpretation, shown honestly in the UI. */
  source?: "gemini" | "local";
  /** For payment_received: the open sale this payment should be applied to. */
  linkedSaleId?: string | null;
}

export type VoiceInterpretation = Partial<{
  intent: string;
  itemDescription: string | null;
  quantity: number | null;
  totalKobo: number | string | null;
  amountPaidKobo: number | string | null;
  balanceKobo: number | string | null;
  paymentMethod: string | null;
  customerName: string | null;
  saleDate: string | null;
  confidence: number;
  notes: string[];
}>;

const SMALL_NUMBERS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

export function normalizeVoiceIntent(raw: unknown): VoiceIntent {
  const value = String(raw ?? "").trim().toLowerCase();
  if (value === "sale" || value === "record_sale" || value === "new_sale") {
    return "sale";
  }
  if (
    value === "payment_received" ||
    value === "payment" ||
    value === "instalment" ||
    value === "installment"
  ) {
    return "payment_received";
  }
  return "unknown";
}

export function normalizePaymentMethod(raw: unknown): PaymentMethod | null {
  const value = String(raw ?? "").trim().toLowerCase();
  if (!value) return null;
  if (
    value.includes("transfer") ||
    value.includes("bank") ||
    value.includes("opay") ||
    value.includes("moniepoint") ||
    value.includes("palmpay") ||
    value.includes("kuda") ||
    value.includes("gtb") ||
    value.includes("zenith") ||
    value.includes("access") ||
    value.includes("uba") ||
    value.includes("pos")
  ) {
    return "transfer";
  }
  if (value.includes("cash")) return "cash";
  if (
    value.includes("card") ||
    value.includes("other") ||
    value.includes("cheque") ||
    value.includes("check")
  ) {
    return "other";
  }
  return null;
}

function wordsToNumber(phrase: string): number | null {
  const tokens = phrase
    .trim()
    .toLowerCase()
    .replace(/\band\b/g, " ")
    .replace(/[-–]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return null;

  let total = 0;
  let current = 0;
  let sawNumber = false;

  for (const token of tokens) {
    if (token in SMALL_NUMBERS) {
      current += SMALL_NUMBERS[token]!;
      sawNumber = true;
      continue;
    }
    if (token === "hundred") {
      current = (current || 1) * 100;
      sawNumber = true;
      continue;
    }
    if (token === "thousand") {
      total += (current || 1) * 1000;
      current = 0;
      sawNumber = true;
      continue;
    }
    if (token === "million") {
      total += (current || 1) * 1_000_000;
      current = 0;
      sawNumber = true;
      continue;
    }
    if (/^\d+$/.test(token)) {
      current += Number(token);
      sawNumber = true;
      continue;
    }
    return null;
  }

  if (!sawNumber) return null;
  const result = total + current;
  return Number.isSafeInteger(result) ? result : null;
}

/** Parses spoken or written naira amounts into whole kobo. */
export function parseSpokenAmountToKobo(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;

  const compact = trimmed.replace(/[₦,\s]/g, "");
  const kShorthand = parseNairaInputToKobo(compact);
  if (kShorthand !== null) return kShorthand;

  const phrase = trimmed
    .replace(/₦|ngn|nairas?/g, " ")
    .replace(/[-–]/g, " ")
    .replace(/[,\s]+/g, " ")
    .trim();
  const numeric = wordsToNumber(phrase);
  if (numeric === null || numeric < 0) return null;
  return numeric * 100;
}

function deriveBalance(
  totalKobo: number | null,
  amountPaidKobo: number | null
): number | null {
  if (totalKobo === null || amountPaidKobo === null) return null;
  return totalKobo - amountPaidKobo;
}

function normalizeQuantity(raw: number | string | null): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const parsed =
    typeof raw === "number"
      ? raw
      : /^\d+$/.test(raw.trim())
      ? Number(raw.trim())
      : wordsToNumber(raw);
  if (parsed === null || !Number.isSafeInteger(parsed) || parsed <= 0 || parsed > 999) {
    return null;
  }
  return parsed;
}

function normalizeKobo(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw >= 0 && raw <= 10_000_000_000
      ? raw
      : null;
  }
  const text = String(raw).trim();
  if (/^\d+$/.test(text)) {
    return normalizeKobo(Number(text));
  }
  return parseSpokenAmountToKobo(text);
}

function cleanItemDescription(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^(i sold|sold|record a sale of|a sale of|an order of|order of|items?:)\s+/i, "")
    .replace(/\s+(for|worth|to|at)\s+.*$/i, "")
    .trim();
  return cleaned || null;
}

function cleanCustomerName(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^(customer:|for|to)\s+/i, "")
    .replace(/\s+(just paid|paid|owes|bought|purchased).*$/i, "")
    .trim();
  if (!cleaned || cleaned.length > 60) return null;
  return cleaned;
}

/** Build a validated, calculation-safe draft from untrusted AI JSON. */
export function buildSaleDraftFromInterpretation(
  interpretation: VoiceInterpretation,
  todayLagos: string = getLagosTodayISO(),
  source: "gemini" | "local" = "gemini"
): VoiceDraft {
  const intent = normalizeVoiceIntent(interpretation.intent);
  const totalKobo = normalizeKobo(interpretation.totalKobo);
  const amountPaidKobo = normalizeKobo(interpretation.amountPaidKobo);
  const saleDate =
    interpretation.saleDate && isValidISODate(interpretation.saleDate)
      ? interpretation.saleDate
      : todayLagos;

  const notes = Array.isArray(interpretation.notes)
    ? interpretation.notes.filter((n): n is string => typeof n === "string").slice(0, 4)
    : [];

  return {
    intent,
    itemDescription: cleanItemDescription(interpretation.itemDescription ?? null),
    quantity: normalizeQuantity(interpretation.quantity ?? null),
    totalKobo: intent === "payment_received" ? null : totalKobo,
    amountPaidKobo,
    balanceKobo:
      intent === "payment_received" ? null : deriveBalance(totalKobo, amountPaidKobo),
    paymentMethod: normalizePaymentMethod(interpretation.paymentMethod),
    customerName: cleanCustomerName(interpretation.customerName ?? null),
    saleDate,
    confidence:
      typeof interpretation.confidence === "number" &&
      interpretation.confidence >= 0 &&
      interpretation.confidence <= 1
        ? interpretation.confidence
        : 0.5,
    notes,
    source,
    linkedSaleId: null,
  };
}

/**
 * Deterministic local fallback/sanity parser for everyday Nigerian sales speech.
 * Used when Gemini is unavailable or to double-check amounts before AI is trusted.
 * Never guesses an amount that isn't in the transcript.
 */
export function interpretVoiceTextDeterministically(
  transcript: string,
  todayLagos: string = getLagosTodayISO()
): VoiceDraft {
  const text = transcript.trim();
  const lower = text.toLowerCase();

  const isPaymentReceived =
    /\b(just paid me|paid me|payment (received|from)|paid (the |his |her |their )?(outstanding|balance|remaining|installment|instalment|deposit))\b/.test(
      lower
    ) && !/\bi sold\b|\brecord a sale\b|\bsale of\b/.test(lower);

  const isSale =
    /\bi sold\b|\brecord a sale\b|\bsold\b|\bsale of\b|\bdeposit of\b|\bbought\b/.test(
      lower
    );

  const intent: VoiceIntent = isPaymentReceived
    ? "payment_received"
    : isSale
    ? "sale"
    : "unknown";

  const amountMatches = Array.from(
    lower.matchAll(
      /(?:(?:₦|naira|ngn)\s*)?((?:\d[\d,]*(?:\.\d+)?k?)|(?:[a-z]+(?:[- ][a-z]+)*\s*(?:hundred|thousand|million)?(?:\s+[a-z]+)?))\s*(?:naira|ngn|₦)?/gi
    )
  )
    .map((match) => ({
      raw: match[1] ?? "",
      kobo: parseSpokenAmountToKobo(match[1] ?? ""),
    }))
    .filter((item) => item.kobo !== null && item.kobo > 0);

  let totalKobo: number | null = null;
  let amountPaidKobo: number | null = null;
  let inferredBalanceKobo: number | null = null;
  let paidInFull = /\b(paid everything|paid in full|fully paid|paid up|complete payment)\b/.test(
    lower
  );

  const extractAfter = (pattern: RegExp): number | null => {
    const match = lower.match(pattern);
    if (!match?.groups?.amount) return null;
    return parseSpokenAmountToKobo(match.groups.amount);
  };

  if (intent === "payment_received") {
    amountPaidKobo = extractAfter(
      /(?:paid me|received|payment of|paid|deposit of)\s+(?<amount>[a-z\d][a-z\d,\s-]*?)(?:\s+naira|\s+for\b|\s+on\b|\s+by\b|\s*[,.;!]|\s*$)/i
    );
  } else if (intent === "sale") {
    totalKobo =
      extractAfter(
        /(?:worth|total(?: of)?|cost(?:ing)?|amount(?: of)?)\s+(?<amount>[a-z\d][a-z\d,\s-]*?)(?:\s+naira|\s+and\b|\s+with\b|\s+by\b|\s*[,.;!]|\s*$)/i
      ) ??
      extractAfter(
        /for\s+(?!an?\s+(?:order|item|sale|deposit)\b)(?<amount>[a-z\d][a-z\d,\s-]*?)(?:\s+naira|\s+and\b|\s+with\b|\s+by\b|\s*[,.;!]|\s*$)/i
      ) ??
      null;

    amountPaidKobo =
      extractAfter(
        /(?:paid a deposit of|deposit of|paid(?: me)?|collected|received)\s+(?<amount>[a-z\d][a-z\d,\s-]*?)(?:\s+naira|\s+by\b|\s+and\b|\s+for\b|\s+in\b|\s*[,.;!]|\s*$)/i
      ) ?? null;

    inferredBalanceKobo = extractAfter(
      /(?:owes me|balance of|outstanding of|remaining|left to pay)\s+(?<amount>[a-z\d][a-z\d,\s-]*?)(?:\s+naira|\s+by\b|\s*[,.;!]|\s*$)/i
    );

    if (paidInFull && totalKobo !== null) {
      amountPaidKobo = totalKobo;
    } else if (
      totalKobo === null &&
      amountPaidKobo !== null &&
      inferredBalanceKobo !== null
    ) {
      totalKobo = amountPaidKobo + inferredBalanceKobo;
    } else if (
      amountPaidKobo === null &&
      totalKobo !== null &&
      inferredBalanceKobo !== null
    ) {
      amountPaidKobo = totalKobo - inferredBalanceKobo;
    }

    if (
      amountPaidKobo !== null &&
      totalKobo !== null &&
      amountPaidKobo >= totalKobo &&
      !paidInFull
    ) {
      paidInFull = true;
      amountPaidKobo = totalKobo;
    }
  }

  const methodMatch = lower.match(/\b(by\s+)?(bank\s+transfer|transfer|cash|pos|card|opay|moniepoint|palmpay|kuda)\b/);
  const paymentMethod = normalizePaymentMethod(methodMatch?.[2] ?? null);

  let quantity: number | null = null;
  let itemDescription: string | null = null;
  if (intent === "sale") {
    const soldMatch = lower.match(
      /\b(?:i sold|sold|sale of|bought)\s+((?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+)?([a-z][a-z\s-]{1,40}?)(?:\s+(?:for|worth|to|at)\b|[.!]|$)/i
    );
    if (soldMatch) {
      quantity = normalizeQuantity(soldMatch[1]?.trim() ?? null);
      itemDescription = cleanItemDescription(soldMatch[2] ?? null);
    }

    if (!itemDescription) {
      const orderMatch = lower.match(/\bfor an order worth\b|\bfor a deposit of\b/i);
      if (orderMatch) {
        itemDescription = "Order";
      }
    }
  }

  let customerName: string | null = null;
  const customerPatterns = [
    /\b([A-Z][a-z]+)\s+(?:just\s+)?paid\b/,
    /\b(?:customer|for|to)\s+([A-Z][a-z]+)\b/,
    /\b([A-Z][a-z]+)\s+(?:bought|purchased|owes)\b/,
  ];
  for (const pattern of customerPatterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      customerName = cleanCustomerName(match[1]);
      break;
    }
  }
  if (!customerName) {
    const lowerCustomer = lower.match(/\b(?:for|from|customer)\s+([a-z]+)\s+(?:just\s+)?paid\b/);
    customerName = cleanCustomerName(lowerCustomer?.[1] ?? null);
  }

  const balanceKobo =
    intent === "sale" ? deriveBalance(totalKobo, amountPaidKobo) : null;

  return {
    intent,
    itemDescription,
    quantity,
    totalKobo,
    amountPaidKobo,
    balanceKobo,
    paymentMethod,
    customerName,
    saleDate: todayLagos,
    confidence: totalKobo !== null || amountPaidKobo !== null ? 0.75 : 0.3,
    notes:
      inferredBalanceKobo !== null && balanceKobo !== null && inferredBalanceKobo !== balanceKobo
        ? ["I recalculated the balance from the sale total and payments."]
        : [],
    source: "local",
    linkedSaleId: null,
  };
}

/** Returns null when the draft is safe to confirm, or a clear blocking message. */
export function completeSaleDraft(draft: VoiceDraft): string | null {
  if (draft.intent === "unknown") {
    return "I'm not sure yet whether this is a sale or a payment. Tell me what happened.";
  }
  if (draft.intent === "payment_received") {
    if (draft.amountPaidKobo === null || draft.amountPaidKobo <= 0) {
      return "How much did the customer pay?";
    }
    return null;
  }
  if (!draft.itemDescription?.trim()) {
    return "What did you sell?";
  }
  if (draft.totalKobo === null || draft.totalKobo <= 0) {
    return "How much was the total sale?";
  }
  if (draft.amountPaidKobo === null) {
    return "How much has the customer paid so far? Say 0 if nothing yet.";
  }
  if (draft.amountPaidKobo > draft.totalKobo) {
    return OVERPAYMENT_ERROR;
  }
  if (
    draft.amountPaidKobo > 0 &&
    draft.amountPaidKobo < draft.totalKobo &&
    draft.paymentMethod === null
  ) {
    return "Was the payment made by transfer or cash?";
  }
  return null;
}

/**
 * How a spoken customer name relates to an order's customer name. Only an
 * "exact" match is one REKORA may act on; a "partial" one ("John" for
 * "John Okafor", or "Ada" for "Adaeze") is offered, never chosen.
 */
export function matchCustomerName(
  spoken: string,
  customerName: string
): "exact" | "partial" | "none" {
  const a = spoken.trim().toLowerCase();
  const b = customerName.trim().toLowerCase();
  if (!a || !b || a === "walk-in customer") return "none";
  if (a === b) return "exact";
  return a.includes(b) || b.includes(a) ? "partial" : "none";
}

/**
 * Conversational follow-up generator. Asks only for missing or ambiguous details,
 * and never guesses which open order a payment belongs to.
 */
export function buildVoiceFollowUp(
  draft: VoiceDraft,
  outstandingOrders: readonly VoiceOpenSale[] = []
): string | null {
  if (draft.intent === "unknown") {
    return "What would you like to record — a sale, or a payment from a customer?";
  }

  if (draft.intent === "payment_received") {
    if (draft.amountPaidKobo === null || draft.amountPaidKobo <= 0) {
      return "How much did the customer pay?";
    }
    if (!draft.customerName) {
      return "Who made this payment?";
    }
    // Once the owner has chosen the order, that settles it for good.
    if (!draft.linkedSaleId) {
      const customerOrders = outstandingOrders.filter(
        (sale) => matchCustomerName(draft.customerName!, sale.customerName) === "exact"
      );
      if (customerOrders.length > 1) {
        return `${draft.customerName} has ${customerOrders.length} open orders. Which order should I apply this payment to?`;
      }
      if (customerOrders.length === 0) {
        return `I couldn't find an open order for ${draft.customerName}. Please choose an existing sale, or record the order first.`;
      }
    }
    if (!draft.paymentMethod) {
      return "Was the payment made by transfer or cash?";
    }
    return null;
  }

  if (!draft.itemDescription?.trim()) {
    return "What did you sell?";
  }
  if (draft.totalKobo === null || draft.totalKobo <= 0) {
    return "How much was the total sale?";
  }
  if (draft.amountPaidKobo === null) {
    return "How much has the customer paid so far? Say 0 if nothing yet.";
  }
  if (draft.amountPaidKobo > draft.totalKobo) {
    return OVERPAYMENT_ERROR;
  }
  if (
    draft.amountPaidKobo > 0 &&
    draft.amountPaidKobo < draft.totalKobo &&
    draft.paymentMethod === null
  ) {
    return "Was the payment made by transfer or cash?";
  }
  if ((draft.balanceKobo ?? 0) > 0 && !draft.customerName) {
    return "Who purchased the items?";
  }
  return null;
}

/** Applies a spoken/text answer to a follow-up question without overwriting known fields. */
export function applyVoiceFollowUpAnswer(
  draft: VoiceDraft,
  answer: string
): VoiceDraft {
  const trimmed = answer.trim();
  if (!trimmed) return draft;
  const lower = trimmed.toLowerCase();
  const next: VoiceDraft = { ...draft };

  const amount = parseSpokenAmountToKobo(trimmed);
  const method = normalizePaymentMethod(trimmed);

  if (draft.intent === "unknown") {
    if (/\bpaid\b|\bpayment\b|\bbalance\b/.test(lower)) {
      next.intent = "payment_received";
    } else if (/\bsold\b|\bsale\b|\border\b/.test(lower)) {
      next.intent = "sale";
    }
    return next;
  }

  if (draft.intent === "payment_received") {
    if (draft.amountPaidKobo === null && amount !== null) {
      next.amountPaidKobo = amount;
    } else if (!draft.customerName && /^[A-Za-z][A-Za-z\s'-]{0,40}$/.test(trimmed) && amount === null && !method) {
      next.customerName = cleanCustomerName(trimmed);
    } else if (method) {
      next.paymentMethod = method;
    }
    return next;
  }

  if (!draft.itemDescription?.trim() && amount === null && !method) {
    next.itemDescription = cleanItemDescription(trimmed);
    return next;
  }

  if (draft.totalKobo === null && amount !== null) {
    next.totalKobo = amount;
    next.balanceKobo = deriveBalance(amount, next.amountPaidKobo);
    return next;
  }

  if (draft.amountPaidKobo === null && amount !== null) {
    next.amountPaidKobo = amount;
    next.balanceKobo = deriveBalance(next.totalKobo, amount);
    return next;
  }

  if (method) {
    next.paymentMethod = method;
    return next;
  }

  if (!draft.customerName && amount === null && !method) {
    next.customerName = cleanCustomerName(trimmed);
  }

  return next;
}

/**
 * Resolves a spoken/typed answer to "Which order should I apply this payment
 * to?". Returns the single order the answer clearly describes, or null when
 * nothing matches or two orders match equally well (never guess).
 */
export function pickOrderFromAnswer(
  orders: ReadonlyArray<{ id: string; customerName: string; description: string }>,
  answer: string
): { id: string } | null {
  const words = answer
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 2);
  if (!words.length || !orders.length) return null;

  const scored = orders
    .map((order) => ({
      id: order.id,
      score: words.filter((word) =>
        `${order.customerName} ${order.description}`.toLowerCase().includes(word)
      ).length,
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  if (!scored.length) return null;
  if (scored.length > 1 && scored[0]!.score === scored[1]!.score) return null;
  return { id: scored[0]!.id };
}
