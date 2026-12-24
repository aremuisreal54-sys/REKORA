import { getLagosTodayISO, isValidISODate } from "@/lib/dates";
import { parseNairaInputToKobo } from "@/lib/money";

export type PaymentDirection = "received" | "sent" | "unknown";
export type PaymentReceiptStatus =
  | "successful"
  | "pending"
  | "failed"
  | "unknown";

export interface PaymentExtraction {
  direction: PaymentDirection;
  amountKobo: number | null;
  /** Africa/Lagos calendar date YYYY-MM-DD, only when confidently read. */
  paidOn: string | null;
  reference: string | null;
  counterparty: string | null;
  description: string | null;
  provider: string | null;
  status: PaymentReceiptStatus;
  confidence: number;
  unconfirmedFields: string[];
  /** Always true: a screenshot is never proof of settlement without user confirmation. */
  needsVerification: true;
  source: "gemini" | "manual";
  /** Client-computed SHA-256 of the image bytes, used for duplicate evidence detection. */
  imageHash?: string | null;
}

export type PaymentExtractionRaw = Partial<{
  direction: string;
  amount: number | string | null;
  amountKobo: number | string | null;
  paidOn: string | null;
  reference: string | null;
  counterparty: string | null;
  sender: string | null;
  recipient: string | null;
  description: string | null;
  provider: string | null;
  status: string;
  confidence: number;
}>;

function asString(value: unknown, maxLength = 120): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().replace(/\s+/g, " ");
  return cleaned ? cleaned.slice(0, maxLength) : null;
}

function normalizeAmountKobo(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw > 0 && raw <= 10_000_000_000
      ? raw
      : null;
  }
  const text = String(raw).trim();
  if (/^\d+$/.test(text)) {
    return normalizeAmountKobo(Number(text));
  }
  return parseNairaInputToKobo(text.replace(/^(NGN|₦)\s*/i, ""));
}

function normalizeDirection(raw: unknown): PaymentDirection {
  const value = String(raw ?? "").trim().toLowerCase();
  if (value === "received" || value === "credit" || value === "in") {
    return "received";
  }
  if (value === "sent" || value === "debit" || value === "out") {
    return "sent";
  }
  return "unknown";
}

function normalizeStatus(raw: unknown): PaymentReceiptStatus {
  const value = String(raw ?? "").trim().toLowerCase();
  if (value.includes("success") || value.includes("completed")) return "successful";
  if (value.includes("pending") || value.includes("processing")) return "pending";
  if (value.includes("fail") || value.includes("reversed") || value.includes("declined")) {
    return "failed";
  }
  return "unknown";
}

/** Validates untrusted AI/OCR output; unreadable fields stay null. */
export function normalizePaymentExtraction(
  raw: PaymentExtractionRaw,
  todayLagos: string
): PaymentExtraction {
  const amountKobo = normalizeAmountKobo(raw.amountKobo ?? raw.amount ?? null);
  const direction = normalizeDirection(raw.direction);
  const status = normalizeStatus(raw.status);
  const paidOnCandidate = asString(raw.paidOn, 40);
  const paidOn =
    paidOnCandidate && isValidISODate(paidOnCandidate) ? paidOnCandidate : null;
  const reference = asString(raw.reference, 80);
  const counterparty =
    asString(raw.counterparty) ??
    asString(raw.sender) ??
    asString(raw.recipient);
  const description = asString(raw.description);
  const provider = asString(raw.provider, 60);

  const unconfirmedFields: string[] = [];
  if (amountKobo === null) unconfirmedFields.push("amount");
  if (direction === "unknown") unconfirmedFields.push("direction");
  if (status !== "successful") unconfirmedFields.push("status");
  if (!paidOn) unconfirmedFields.push("date");
  if (!reference) unconfirmedFields.push("reference");
  if (!counterparty) unconfirmedFields.push("counterparty");

  return {
    direction,
    amountKobo,
    paidOn,
    reference,
    counterparty,
    description,
    provider,
    status,
    confidence:
      typeof raw.confidence === "number" &&
      raw.confidence >= 0 &&
      raw.confidence <= 1
        ? raw.confidence
        : 0.5,
    unconfirmedFields,
    needsVerification: true,
    source: "gemini",
    imageHash: null,
  };
}

/** Questions shown when extraction is incomplete or unsafe (not a settlement proof). */
export function buildPaymentDraftQuestions(
  extraction: PaymentExtraction
): string[] {
  const questions: string[] = [];
  if (extraction.status === "failed") {
    questions.push("This receipt appears to show a failed payment. Please check before saving.");
  }
  if (extraction.status === "pending") {
    questions.push("This payment looks pending. Only record it once you've confirmed the money arrived.");
  }
  if (extraction.direction === "sent") {
    questions.push("This looks like money you sent, not money received. Please confirm the direction.");
  }
  if (extraction.amountKobo === null) {
    questions.push("We couldn't read the payment amount. Please enter it.");
  }
  return questions;
}

/** Converts stored evidence metadata into the same shape used for duplicate checks. */
export function paymentEvidenceToExtraction(record: {
  extracted: Record<string, unknown>;
  image_hash: string;
  reference: string | null;
  amount_kobo: number | null;
}): PaymentExtraction {
  const raw = (record.extracted ?? {}) as PaymentExtractionRaw;
  const extraction = normalizePaymentExtraction(raw, getLagosTodayISO());
  return {
    ...extraction,
    reference: record.reference ?? extraction.reference,
    amountKobo: record.amount_kobo ?? extraction.amountKobo,
    imageHash: record.image_hash,
    source: extraction.source,
  };
}

/** Detects the same evidence or an already-imported payment reference. */
export function detectDuplicatePaymentEvidence(
  candidate: PaymentExtraction,
  existing: readonly PaymentExtraction[]
): string | null {
  if (
    candidate.imageHash &&
    existing.some((item) => item.imageHash && item.imageHash === candidate.imageHash)
  ) {
    return "This screenshot was already imported.";
  }

  if (
    candidate.reference &&
    existing.some(
      (item) =>
        item.reference?.trim().toLowerCase() ===
          candidate.reference!.trim().toLowerCase() &&
        item.amountKobo === candidate.amountKobo
    )
  ) {
    return "A payment with this reference and amount was already recorded.";
  }

  return null;
}
