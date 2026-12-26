import { NextResponse } from "next/server";
import { authorizeAiRequest } from "@/lib/ai/auth";
import {
  interpretVoiceAudioWithGemini,
  interpretVoiceWithGemini,
  isGoogleAiConfigured,
} from "@/lib/ai/gemini";
import {
  buildVoiceFollowUp,
  interpretVoiceTextDeterministically,
  matchCustomerName,
  type VoiceDraft,
} from "@/lib/ai/voice-draft";
import { getLagosTodayISO } from "@/lib/dates";
import { listOwing } from "@/lib/data/repository";
import { reportError } from "@/lib/monitoring";

const MAX_TRANSCRIPT_LENGTH = 2000;
const MAX_AUDIO_BASE64_LENGTH = 5 * 1024 * 1024; // ~3.7 MB of recording
// Formats Gemini accepts and phone browsers actually record:
// webm (Chrome/Android), m4a/aac (Safari/iOS), ogg (Firefox), wav (test hooks).
const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/m4a",
  "audio/aac",
  "audio/ogg",
  "audio/wav",
]);

interface InterpretVoiceBody {
  transcript?: unknown;
  audioBase64?: unknown;
  mimeType?: unknown;
}

/**
 * Converts a spoken/text business note into a structured, untrusted draft.
 * Accepts either { transcript } or { audioBase64, mimeType } (recorded speech
 * fallback for browsers without SpeechRecognition). Customer and open-sale
 * records are never sent to the AI; matching happens against the database
 * here. Never writes to the database: the client must review and confirm.
 */
export async function POST(request: Request) {
  let auth: Awaited<ReturnType<typeof authorizeAiRequest>>;
  try {
    auth = await authorizeAiRequest(request, "voice");
  } catch (error) {
    reportError(error, { source: "ai-voice-auth" });
    return NextResponse.json(
      { error: "Could not verify your session. Please try again." },
      { status: 500 }
    );
  }
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  let body: InterpretVoiceBody;
  try {
    body = (await request.json()) as InterpretVoiceBody;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const rawTranscript =
    typeof body.transcript === "string" ? body.transcript.trim() : "";
  const audioBase64 =
    typeof body.audioBase64 === "string"
      ? body.audioBase64.replace(/\s+/g, "")
      : "";
  const mimeType =
    typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";

  if (!rawTranscript && !audioBase64) {
    return NextResponse.json(
      { error: "I didn't catch that. Please speak again or type what you said." },
      { status: 400 }
    );
  }
  if (rawTranscript.length > MAX_TRANSCRIPT_LENGTH) {
    return NextResponse.json(
      { error: "That note is too long. Please keep it under 2000 characters." },
      { status: 400 }
    );
  }
  if (audioBase64) {
    if (!ALLOWED_AUDIO_MIME_TYPES.has(mimeType)) {
      return NextResponse.json(
        { error: "That recording format isn't supported. Please try again or type your note." },
        { status: 400 }
      );
    }
    if (audioBase64.length > MAX_AUDIO_BASE64_LENGTH) {
      return NextResponse.json(
        { error: "That recording is too long. Keep it under a minute or type your note." },
        { status: 400 }
      );
    }
  }

  const today = getLagosTodayISO();
  let draft: VoiceDraft;
  let transcript = rawTranscript;
  let warning: string | null = null;

  if (audioBase64) {
    // A recording cannot be parsed without transcription, so there is no
    // local fallback here: fail clearly and let the user retry or type.
    if (!isGoogleAiConfigured()) {
      return NextResponse.json(
        {
          error:
            "Recorded voice isn't switched on for this server yet. Please type what you said instead.",
        },
        { status: 503 }
      );
    }
    try {
      const result = await interpretVoiceAudioWithGemini({
        audioBase64,
        mimeType,
        todayLagos: today,
      });
      draft = result.draft;
      transcript = result.transcript || "(recorded voice note)";
    } catch (error) {
      reportError(error, { source: "ai-voice-audio" });
      return NextResponse.json(
        {
          error:
            "I couldn't listen to that recording. Please try again, or type your note.",
        },
        { status: 502 }
      );
    }
  } else {
    const localDraft = interpretVoiceTextDeterministically(transcript, today);
    draft = localDraft;

    if (isGoogleAiConfigured()) {
      try {
        draft = await interpretVoiceWithGemini(transcript, today);
      } catch (error) {
        reportError(error, { source: "ai-voice-interpret" });
        warning =
          "AI was temporarily unavailable, so I used basic speech parsing. Please double-check the details.";
      }
    } else {
      warning =
        "AI interpretation isn't switched on for this server yet, so I used basic speech parsing. Please double-check the details.";
    }
  }

  // Follow-ups and order matching use the authoritative database context,
  // never AI guesses. No customer records are exposed to the AI.
  let candidateOrders: Array<{
    id: string;
    customerName: string;
    description: string;
    balanceKobo: number;
    saleDate: string;
  }> = [];
  // True unless exactly one open order carries the spoken customer's name:
  // REKORA then leaves the choice to the owner instead of picking for them.
  let orderNeedsChoice = false;
  if (draft.intent === "payment_received") {
    const owing = await listOwing("biggest");
    const rank = (sale: { customer_name: string }) =>
      matchCustomerName(draft.customerName ?? "", sale.customer_name);
    const exact = owing.filter((sale) => rank(sale) === "exact");
    const partial = owing.filter((sale) => rank(sale) === "partial");
    const others = owing.filter((sale) => rank(sale) === "none");

    // Name matches first, then near matches ("John" for "John Okafor"), then
    // the largest other open orders: the spoken name may be a nickname, so the
    // owner always has real orders to choose from.
    candidateOrders = [...exact, ...partial, ...others].slice(0, 8).map((sale) => ({
      id: sale.id,
      customerName: sale.customer_name,
      description: sale.description,
      balanceKobo: Number(sale.balance_kobo),
      saleDate: sale.sale_date,
    }));
    orderNeedsChoice = exact.length !== 1;

    const followUp = buildVoiceFollowUp(
      draft,
      owing.map((sale) => ({
        customerName: sale.customer_name,
        description: sale.description,
        balanceKobo: Number(sale.balance_kobo),
      }))
    );
    return NextResponse.json({
      draft,
      followUp,
      candidateOrders,
      orderNeedsChoice,
      warning,
      transcript,
    });
  }

  return NextResponse.json({
    draft,
    followUp: buildVoiceFollowUp(draft, []),
    candidateOrders: [],
    orderNeedsChoice: false,
    warning,
    transcript,
  });
}
