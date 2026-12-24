import { NextResponse } from "next/server";
import { authorizeAiRequest } from "@/lib/ai/auth";
import { isGoogleAiConfigured, interpretVoiceWithGemini } from "@/lib/ai/gemini";
import {
  buildVoiceFollowUp,
  interpretVoiceTextDeterministically,
  type VoiceDraft,
} from "@/lib/ai/voice-draft";
import { getLagosTodayISO } from "@/lib/dates";
import { listOwing, searchCustomers } from "@/lib/data/repository";
import { reportError } from "@/lib/monitoring";

const MAX_TRANSCRIPT_LENGTH = 2000;

interface InterpretVoiceBody {
  transcript?: unknown;
}

/**
 * Converts spoken/text business notes into a structured, untrusted draft.
 * Never writes to the database: the client must review and confirm first.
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

  const transcript = typeof body.transcript === "string" ? body.transcript.trim() : "";
  if (!transcript) {
    return NextResponse.json(
      { error: "I didn't catch that. Please speak again or type what you said." },
      { status: 400 }
    );
  }
  if (transcript.length > MAX_TRANSCRIPT_LENGTH) {
    return NextResponse.json(
      { error: "That note is too long. Please keep it under 2000 characters." },
      { status: 400 }
    );
  }

  const today = getLagosTodayISO();
  const localDraft = interpretVoiceTextDeterministically(transcript, today);

  let draft: VoiceDraft = localDraft;
  let warning: string | null = null;

  if (isGoogleAiConfigured()) {
    try {
      const [customers, owing] = await Promise.all([
        searchCustomers("", 30),
        listOwing("biggest"),
      ]);
      draft = await interpretVoiceWithGemini(transcript, {
        todayLagos: today,
        customers: customers.map((c) => c.name),
        openSales: owing.slice(0, 20).map((sale) => ({
          id: sale.id,
          customerName: sale.customer_name,
          description: sale.description,
          balanceKobo: Number(sale.balance_kobo),
        })),
      });
    } catch (error) {
      reportError(error, { source: "ai-voice-interpret" });
      warning =
        "AI was temporarily unavailable, so I used basic speech parsing. Please double-check the details.";
    }
  } else {
    warning =
      "AI interpretation isn't switched on for this server yet, so I used basic speech parsing. Please double-check the details.";
  }

  // Follow-ups use the authoritative open-sales context, never AI guesses.
  let candidateOrders: Array<{
    id: string;
    customerName: string;
    description: string;
    balanceKobo: number;
    saleDate: string;
  }> = [];
  if (draft.intent === "payment_received") {
    const owing = await listOwing("biggest");
    const customer = draft.customerName?.trim().toLowerCase() ?? "";
    candidateOrders = owing
      .filter(
        (sale) =>
          !customer ||
          sale.customer_name.trim().toLowerCase() === customer ||
          sale.customer_name.toLowerCase().includes(customer)
      )
      .slice(0, 8)
      .map((sale) => ({
        id: sale.id,
        customerName: sale.customer_name,
        description: sale.description,
        balanceKobo: Number(sale.balance_kobo),
        saleDate: sale.sale_date,
      }));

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
      warning,
      transcript,
    });
  }

  return NextResponse.json({
    draft,
    followUp: buildVoiceFollowUp(draft, []),
    candidateOrders: [],
    warning,
    transcript,
  });
}
