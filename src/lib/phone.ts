/**
 * Normalizes and validates Nigerian mobile phone numbers to E.164 (+234XXXXXXXXXX).
 * Accepts: "0803 412 8890", "08034128890", "2348034128890", "+2348034128890", "8034128890".
 */
const NIGERIAN_MOBILE_SUBSCRIBER_RE = /^(?:70|80|81|90|91)\d{8}$/;

export function normalizeNigerianPhone(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, "");
  if (!digits) {
    return null;
  }

  let subscriber = "";

  if (digits.startsWith("+234")) {
    subscriber = digits.slice(4);
  } else if (digits.startsWith("234") && digits.length === 13) {
    subscriber = digits.slice(3);
  } else if (digits.startsWith("0") && digits.length === 11) {
    subscriber = digits.slice(1);
  } else if (!digits.startsWith("+") && digits.length === 10) {
    subscriber = digits;
  } else {
    return null;
  }

  // Handle "+2340803..." where a user kept the leading zero after +234
  if (subscriber.startsWith("0") && subscriber.length === 11) {
    subscriber = subscriber.slice(1);
  }

  if (!NIGERIAN_MOBILE_SUBSCRIBER_RE.test(subscriber)) {
    return null;
  }

  return `+234${subscriber}`;
}

export function formatNigerianPhoneForDisplay(e164OrLocal: string): string {
  const normalized = normalizeNigerianPhone(e164OrLocal);
  if (!normalized) {
    return e164OrLocal;
  }
  const local = `0${normalized.slice(4)}`;
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
}

/**
 * Redacts phone numbers before logging (TECHNICAL-PRD section 10: logs must not contain phone numbers).
 */
export function maskPhoneForLog(phone: string): string {
  const cleaned = phone.replace(/\s+/g, "");
  if (cleaned.length <= 6) {
    return "***";
  }
  return `${cleaned.slice(0, 4)}***${cleaned.slice(-3)}`;
}
