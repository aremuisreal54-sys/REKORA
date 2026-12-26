/**
 * Server-only Google Gemini API configuration and structured JSON calls.
 * Never expose GOOGLE_API_KEY or GEMINI_API_KEY to the browser (no NEXT_PUBLIC_ prefix).
 */
import { buildSaleDraftFromInterpretation, type VoiceDraft } from "./voice-draft";
import {
  normalizePaymentExtraction,
  type PaymentExtraction,
  type PaymentExtractionRaw,
} from "./payment-draft";

const GEMINI_MODELS = [
  process.env.GEMINI_MODEL?.trim(),
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
].filter((model): model is string => Boolean(model));
const GEMINI_TIMEOUT_MS = 20_000;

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

interface GeminiTextPart {
  text: string;
}
interface GeminiInlinePart {
  inlineData: { mimeType: string; data: string };
}

async function callGeminiJson<T>(params: {
  systemInstruction: string;
  parts: Array<GeminiTextPart | GeminiInlinePart>;
  maxOutputTokens?: number;
}): Promise<T> {
  const apiKey = getGoogleApiKey();
  if (!apiKey) {
    throw new Error("AI extraction is not configured on this server yet.");
  }

  let lastError: Error = new Error("AI service is unavailable.");

  for (const model of GEMINI_MODELS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: params.systemInstruction }] },
            contents: [{ role: "user", parts: params.parts }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0,
              maxOutputTokens: params.maxOutputTokens ?? 4096,
            },
          }),
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        lastError = new Error(`AI service returned HTTP ${response.status}.`);
        if (response.status === 404 || response.status === 503) continue;
        throw lastError;
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? "")
        .join("")
        .trim();

      if (!text) {
        lastError = new Error("AI returned an empty response.");
        continue;
      }

      try {
        return JSON.parse(text) as T;
      } catch {
        throw new Error("AI could not read that clearly. Please try again.");
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        lastError = new Error("AI took too long to respond. Please try again.");
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

export interface VoiceInterpretContext {
  todayLagos: string;
}

const VOICE_SYSTEM_PROMPT = `You interpret short spoken business notes from Nigerian small-business owners for REKORA, a sales and payment tracker.
Return ONLY a JSON object with these keys:
{
  "intent": "sale" | "payment_received" | "unknown",
  "itemDescription": string | null,
  "quantity": number | null,
  "totalKobo": integer | null,
  "amountPaidKobo": integer | null,
  "paymentMethod": "transfer" | "cash" | "other" | null,
  "customerName": string | null,
  "saleDate": "YYYY-MM-DD" | null,
  "transcript": string,
  "confidence": number between 0 and 1,
  "notes": string[]
}
Rules:
- All money is in whole kobo integers (₦1 = 100 kobo). Parse Nigerian speech like "forty-five thousand naira" as 4500000, "45k" as 4500000.
- "paid everything" / "paid in full" means amountPaidKobo equals totalKobo.
- Never fabricate an amount, customer, item or payment method. Use null when not stated.
- Do NOT calculate or output a balance; REKORA computes it authoritatively as totalKobo - amountPaidKobo.
- transcript is the note verbatim (for audio, your transcription of the speech).
- Do not match customers against any record list; REKORA matches names itself. Customer names come only from what was said.
- Never output account numbers, bank passwords, card numbers or OTPs.`;

export interface VoiceAiResult {
  draft: VoiceDraft;
  transcript: string;
}

/**
 * Returns a validated draft; financial arithmetic is recomputed outside the model.
 * Customer and open-sale records are deliberately NOT sent to the model
 * (privacy): REKORA matches names against its own database after extraction.
 */
export async function interpretVoiceWithGemini(
  transcript: string,
  todayLagos: string
): Promise<VoiceDraft> {
  const raw = await callGeminiJson<Record<string, unknown>>({
    systemInstruction: VOICE_SYSTEM_PROMPT,
    parts: [
      {
        text: JSON.stringify({
          transcript: transcript.slice(0, 2000),
          todayLagos,
        }),
      },
    ],
  });

  return buildSaleDraftFromInterpretation(raw as never, todayLagos, "gemini");
}

/** Speech fallback for browsers without SpeechRecognition: transcribe + interpret a recording. */
export async function interpretVoiceAudioWithGemini(params: {
  audioBase64: string;
  mimeType: string;
  todayLagos: string;
}): Promise<VoiceAiResult> {
  const raw = await callGeminiJson<Record<string, unknown>>({
    systemInstruction: VOICE_SYSTEM_PROMPT,
    maxOutputTokens: 1024,
    parts: [
      {
        text: `Today in Lagos: ${params.todayLagos}. Transcribe the spoken note, then interpret it.`,
      },
      {
        inlineData: { mimeType: params.mimeType, data: params.audioBase64 },
      },
    ],
  });

  return {
    draft: buildSaleDraftFromInterpretation(raw as never, params.todayLagos, "gemini"),
    transcript:
      typeof raw.transcript === "string" ? raw.transcript.trim() : "",
  };
}

const PAYMENT_SYSTEM_PROMPT = `You read Nigerian bank and fintech payment receipts (OPay, Moniepoint, PalmPay, Kuda, GTBank, Zenith, Access, UBA, First Bank, Stanbic, POS slips, etc.) from a single screenshot.
Return ONLY a JSON object with these keys:
{
  "direction": "received" | "sent" | "unknown",
  "directionEvidence": string | null,
  "amount": string | null,
  "paidOn": "YYYY-MM-DD" | null,
  "reference": string | null,
  "sender": string | null,
  "recipient": string | null,
  "description": string | null,
  "provider": string | null,
  "status": "successful" | "pending" | "failed" | "unknown",
  "confidence": number between 0 and 1
}
Rules:
- direction is from the point of view of the person whose app screen this is, and must be backed by words printed on the receipt. directionEvidence is those exact words, quoted verbatim (for example "Debit alert", "You sent", "Credit alert", "You received"). Use "sent" ONLY when the receipt clearly shows money leaving that person's account, and quote the words that show it. Use "received" ONLY when it clearly shows money arriving, and quote them.
- "Transfer successful", "Payment successful" or a plain transfer between two named people with no debit/credit wording proves nothing about direction: the same receipt means sent to one person and received by the other. Then direction is "unknown" and directionEvidence is null.
- sender is who paid; recipient is who was paid. Copy the names as printed.
- Read only what is clearly visible. Use null for anything blurry, missing or uncertain.
- Do not assume a receipt proves settlement; report the status exactly as shown.
- Ignore unrelated screen content, notifications and personal details not needed for a payment receipt.
- Never output account numbers, card numbers, PINs or OTPs.
- Today's Lagos date is provided in the user message for relative dates like "Today".`;

export async function extractPaymentWithGemini(params: {
  imageBase64: string;
  mimeType: string;
  todayLagos: string;
}): Promise<PaymentExtraction> {
  const raw = await callGeminiJson<PaymentExtractionRaw>({
    systemInstruction: PAYMENT_SYSTEM_PROMPT,
    maxOutputTokens: 512,
    parts: [
      { text: `Today in Lagos: ${params.todayLagos}. Extract the payment receipt fields.` },
      {
        inlineData: {
          mimeType: params.mimeType,
          data: params.imageBase64,
        },
      },
    ],
  });

  return {
    ...normalizePaymentExtraction(raw, params.todayLagos),
    source: "gemini",
  };
}
