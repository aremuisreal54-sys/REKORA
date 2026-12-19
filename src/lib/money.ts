export const KOBO_PER_NAIRA = 100;

/**
 * Parses a user-entered naira string into whole kobo.
 * Supports commas ("45,000"), currency symbols ("₦45,000"), and "k" shorthand ("45k", "45.5k").
 * Returns null if the input cannot be parsed as a valid non-negative whole-naira amount.
 */
export function parseNairaInputToKobo(raw: string): number | null {
  const cleaned = raw
    .trim()
    .replace(/[₦,\s]/g, "")
    .toLowerCase();

  if (!cleaned) {
    return null;
  }

  const hasKSuffix = cleaned.endsWith("k");
  const numericPart = hasKSuffix ? cleaned.slice(0, -1) : cleaned;

  if (!/^\d+(\.\d+)?$/.test(numericPart)) {
    return null;
  }

  const [wholePart = "0", decimalPart = ""] = numericPart.split(".");

  if (hasKSuffix) {
    // e.g. "45k" -> 45,000 naira; "45.5k" -> 45,500 naira; "1.25k" -> 1,250 naira
    if (decimalPart.length > 3) {
      return null;
    }
    const wholeNaira = Number(wholePart) * 1000;
    const paddedDecimal = decimalPart.padEnd(3, "0");
    const extraNaira = Number(paddedDecimal);
    const totalNaira = wholeNaira + extraNaira;
    if (!Number.isSafeInteger(totalNaira)) {
      return null;
    }
    return totalNaira * KOBO_PER_NAIRA;
  }

  // Whole-naira rule in v1: reject sub-naira decimals when not using "k" shorthand
  if (decimalPart.length > 0 && Number(decimalPart) !== 0) {
    return null;
  }

  const wholeNaira = Number(wholePart);
  if (!Number.isSafeInteger(wholeNaira)) {
    return null;
  }

  return wholeNaira * KOBO_PER_NAIRA;
}

/**
 * Formats kobo as Nigerian Naira with comma separators (e.g. 4500000 -> "₦45,000").
 */
export function formatKoboAsNaira(kobo: number): string {
  const sign = kobo < 0 ? "-" : "";
  const absKobo = Math.abs(Math.trunc(kobo));
  const wholeNaira = Math.floor(absKobo / KOBO_PER_NAIRA);
  const remKobo = absKobo % KOBO_PER_NAIRA;

  const formattedWhole = wholeNaira.toLocaleString("en-NG");
  if (remKobo === 0) {
    return `${sign}₦${formattedWhole}`;
  }

  return `${sign}₦${formattedWhole}.${String(remKobo).padStart(2, "0")}`;
}

/**
 * Converts kobo to whole naira for editing inside whole-naira form inputs.
 */
export function koboToNairaInputString(kobo: number): string {
  if (kobo <= 0) {
    return "";
  }
  return String(Math.round(kobo / KOBO_PER_NAIRA));
}
