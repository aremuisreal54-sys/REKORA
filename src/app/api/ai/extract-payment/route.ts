import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeAiRequest } from "@/lib/ai/auth";
import { extractPaymentWithGemini, isGoogleAiConfigured } from "@/lib/ai/gemini";
import {
  detectDuplicatePaymentEvidence,
  paymentEvidenceToExtraction,
  type PaymentExtraction,
} from "@/lib/ai/payment-draft";
import { getLagosTodayISO } from "@/lib/dates";
import { listPaymentEvidence, savePaymentEvidence } from "@/lib/data/repository";
import { reportError } from "@/lib/monitoring";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BASE64_LENGTH = 6 * 1024 * 1024; // ~4.5 MB of image bytes

interface ExtractPaymentBody {
  imageBase64?: unknown;
  mimeType?: unknown;
}

export async function POST(request: Request) {
  let auth: Awaited<ReturnType<typeof authorizeAiRequest>>;
  try {
    auth = await authorizeAiRequest(request, "payment");
  } catch (error) {
    reportError(error, { source: "ai-payment-auth" });
    return NextResponse.json(
      { error: "Could not verify your session. Please try again." },
      { status: 500 }
    );
  }
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!isGoogleAiConfigured()) {
    return NextResponse.json(
      {
        error:
          "Screenshot reading isn't switched on for this server yet. You can still type the payment details manually.",
      },
      { status: 503 }
    );
  }

  let body: ExtractPaymentBody;
  try {
    body = (await request.json()) as ExtractPaymentBody;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const mimeType = typeof body.mimeType === "string" ? body.mimeType.toLowerCase() : "";
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      { error: "Please choose a JPEG, PNG or WebP screenshot." },
      { status: 400 }
    );
  }

  const rawBase64 =
    typeof body.imageBase64 === "string"
      ? body.imageBase64.replace(/\s+/g, "")
      : "";
  if (!rawBase64 || rawBase64.length > MAX_BASE64_LENGTH) {
    return NextResponse.json(
      { error: "Please choose a smaller screenshot (under 4.5 MB)." },
      { status: 400 }
    );
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64)) {
    return NextResponse.json(
      { error: "That image could not be read. Please try another screenshot." },
      { status: 400 }
    );
  }

  // Server-computed fingerprint: clients cannot bypass duplicate detection.
  const bytes = Buffer.from(rawBase64, "base64");
  if (bytes.length === 0 || bytes.length > 4.5 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Please choose a smaller screenshot (under 4.5 MB)." },
      { status: 400 }
    );
  }
  const imageHash = crypto.createHash("sha256").update(bytes).digest("hex");

  let extraction: PaymentExtraction;
  let duplicate: string | null;
  let evidenceId: string | null = null;

  try {
    const existing = (await listPaymentEvidence()).map(paymentEvidenceToExtraction);
    extraction = {
      ...(await extractPaymentWithGemini({
        imageBase64: rawBase64,
        mimeType,
        todayLagos: getLagosTodayISO(),
      })),
      imageHash,
    };
    duplicate = detectDuplicatePaymentEvidence(extraction, existing);

    if (!duplicate) {
      const saved = await savePaymentEvidence({
        imageHash,
        mimeType: mimeType as "image/jpeg" | "image/png" | "image/webp",
        extracted: extraction as unknown as Record<string, unknown>,
        reference: extraction.reference,
        amountKobo: extraction.amountKobo,
        status: "draft",
      });
      if (saved.ok) evidenceId = saved.data.id;
      else if (saved.code === "DUPLICATE_WARNING") {
        duplicate = saved.error;
      } else {
        throw new Error(saved.error);
      }
    }
  } catch (error) {
    reportError(error, { source: "ai-payment-extract" });
    return NextResponse.json(
      {
        error:
          error instanceof Error && /configured|AI|HTTP|timeout/i.test(error.message)
            ? error.message
            : "We couldn't read that screenshot. Please try a clearer image or enter the details manually.",
      },
      { status: 502 }
    );
  }

  return NextResponse.json({ extraction, duplicate, evidenceId });
}
