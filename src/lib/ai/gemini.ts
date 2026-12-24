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
  customers: readonly string[];
  openSales: readonly {
    id: string;
    customerName: string;
    description: string;
    balanceKobo: number;
  }[];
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
  "confidence": number between 0 and 1,
  "notes": string[]
}
Rules:
- All money is in whole kobo integers (₦1 = 100 kobo). Parse Nigerian speech like "forty-five thousand naira" as 4500000, "45k" as 4500000.
- "paid everything" / "paid in full" means amountPaidKobo equals totalKobo.
- Never fabricate an amount, customer, item or payment method. Use null when not stated.
- Do NOT calculate or output a balance; REKORA computes it authoritatively as totalKobo - amountPaidKobo.
- Today's Lagos date is provided in the user message.
- Known customers and open sales are context only; use them to match a mentioned name, never to invent a payment allocation.
- Never output account numbers, bank passwords, card numbers or OTPs.`;

/** Returns a validated draft; financial arithmetic is recomputed outside the model. */
export async function interpretVoiceWithGemini(
  transcript: string,
  context: VoiceInterpretContext
): Promise<VoiceDraft> {
  const raw = await callGeminiJson<Record<string, unknown>>({
    systemInstruction: VOICE_SYSTEM_PROMPT,
    parts: [
      {
        text: JSON.stringify({
          transcript: transcript.slice(0, 2000),
          todayLagos: context.todayLagos,
          knownCustomers: context.customers.slice(0, 30),
          openSales: context.openSales.slice(0, 20),
        }),
      },
    ],
  });

  return buildSaleDraftFromInterpretation(raw as never, context.todayLagos, "gemini");
}

const PAYMENT_SYSTEM_PROMPT = `You read Nigerian bank and fintech payment receipts (OPay, Moniepoint, PalmPay, Kuda, GTBank, Zenith, Access, UBA, First Bank, Stanbic, POS slips, etc.) from a single screenshot.
Return ONLY a JSON object with these keys:
{
  "direction": "received" | "sent" | "unknown",
  "amount": string | null,
  "paidOn": "YYYY-MM-DD" | null,
  "reference": string | null,
  "counterparty": string | null,
  "description": string | null,
  "provider": string | null,
  "status": "successful" | "pending" | "failed" | "unknown",
  "confidence": number between 0 and 1
}
Rules:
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
