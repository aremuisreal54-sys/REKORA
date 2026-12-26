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
  /**
   * The two parties as printed on the receipt. Which one is the owner's
   * customer depends on direction, so both are kept and the UI picks.
   */
  sender: string | null;
  recipient: string | null;
  /** Shorthand: `counterparty` if the model gave one, else sender, else recipient. */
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
  /** Verbatim receipt wording the reader says shows the direction. */
  directionEvidence: string | null;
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

// Words a receipt must actually print before its direction is trusted.
// "Transfer successful" is equally a sent payment and a received one,
// depending on whose phone it was photographed on, so it proves neither.
const SENT_EVIDENCE =
  /\b(you sent|sent|debit|withdrawn?|transfer to|paid to|you paid)\b/i;
const RECEIVED_EVIDENCE =
  /\b(you received|received|credit|deposit|transfer from|payment from|paid by|inflow)\b/i;

/**
 * The direction the reader claims counts only when it quotes receipt wording
 * that shows the same thing. Anything else is left for the owner to decide.
 */
function resolveDirection(
  raw: Pick<PaymentExtractionRaw, "direction" | "directionEvidence">
): PaymentDirection {
  const value = String(raw.direction ?? "").trim().toLowerCase();
  const wantsSent = value === "sent" || value === "debit" || value === "out";
  const wantsReceived =
    value === "received" || value === "credit" || value === "in";
  if (!wantsSent && !wantsReceived) return "unknown";

  const evidence = asString(raw.directionEvidence, 160) ?? "";
  const showsSent = SENT_EVIDENCE.test(evidence);
  const showsReceived = RECEIVED_EVIDENCE.test(evidence);
  if (showsSent === showsReceived) return "unknown";
  if (showsSent) return wantsSent ? "sent" : "unknown";
  return wantsReceived ? "received" : "unknown";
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
  const direction = resolveDirection(raw);
  const status = normalizeStatus(raw.status);
  const paidOnCandidate = asString(raw.paidOn, 40);
  const paidOn =
    paidOnCandidate && isValidISODate(paidOnCandidate) ? paidOnCandidate : null;
  const reference = asString(raw.reference, 80);
  const sender = asString(raw.sender);
  const recipient = asString(raw.recipient);
  const counterparty = asString(raw.counterparty) ?? sender ?? recipient;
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
    sender,
    recipient,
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

/**
 * The person a payment belongs with, given which side of the receipt the
 * owner is on: whoever paid when money came in, whoever was paid when money
 * went out. Falls back to whichever party the receipt named.
 */
export function counterpartyForDirection(
  extraction: Pick<PaymentExtraction, "sender" | "recipient" | "counterparty">,
  direction: "received" | "sent"
): string | null {
  const preferred =
    direction === "received" ? extraction.sender : extraction.recipient;
  return preferred ?? extraction.counterparty;
}

/**
 * The receipt fields REKORA keeps with a confirmed payment. Everything else
 * the AI read from the picture (names, descriptions, confidence) is dropped:
 * the privacy page promises only a fingerprint and confirmed fields are kept.
 */
export function pickEvidenceFields(
  extracted: Record<string, unknown>
): Record<string, unknown> {
  const raw = extracted as PaymentExtractionRaw;
  const paidOn = asString(raw.paidOn, 40);
  return {
    direction: resolveDirection(raw),
    amountKobo: normalizeAmountKobo(raw.amountKobo ?? raw.amount ?? null),
    paidOn: paidOn && isValidISODate(paidOn) ? paidOn : null,
    reference: asString(raw.reference, 80),
    provider: asString(raw.provider, 60),
    status: normalizeStatus(raw.status),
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
  if (extraction.direction === "unknown") {
    questions.push(
      "The receipt doesn't say whether you received or sent this money. Choose the right option below."
    );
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
  /** The direction the owner confirmed when saving, when there is one. */
  direction?: string | null;
}): PaymentExtraction {
  const raw = (record.extracted ?? {}) as PaymentExtractionRaw;
  const extraction = normalizePaymentExtraction(raw, getLagosTodayISO());
  const confirmed = record.direction;
  return {
    ...extraction,
    direction:
      confirmed === "sent" || confirmed === "received"
        ? confirmed
        : extraction.direction,
    reference: record.reference ?? extraction.reference,
    amountKobo: record.amount_kobo ?? extraction.amountKobo,
    imageHash: record.image_hash,
    source: extraction.source,
  };
}

export const EVIDENCE_ALREADY_RECORDED =
  "This screenshot was already used to record a payment.";
export const EVIDENCE_IN_ANOTHER_WINDOW =
  "This screenshot is already being recorded in another window. Finish or close it there first.";
/** Unlinked receipt claims older than this are purged on the business's next import. */
export const EVIDENCE_CLAIM_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** A claim taken by another request more recently than this is treated as in flight. */
export const EVIDENCE_CLAIM_IN_FLIGHT_MS = 5 * 60 * 1000;

/** Detects the same evidence or an already-imported payment reference. */
export function detectDuplicatePaymentEvidence(
  candidate: PaymentExtraction,
  existing: readonly PaymentExtraction[]
): string | null {
  if (
    candidate.imageHash &&
    existing.some((item) => item.imageHash && item.imageHash === candidate.imageHash)
  ) {
    return EVIDENCE_ALREADY_RECORDED;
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
