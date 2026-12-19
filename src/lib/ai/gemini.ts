/**
 * Server-only Google Gemini API configuration.
 * Never expose GOOGLE_API_KEY or GEMINI_API_KEY to the browser (no NEXT_PUBLIC_ prefix).
 */
export function getGoogleApiKey(): string | null {
  const key =
    process.env.GOOGLE_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    "";
  return key || null;
}

export function isGoogleAiConfigured(): boolean {
  return getGoogleApiKey() !== null;
}
