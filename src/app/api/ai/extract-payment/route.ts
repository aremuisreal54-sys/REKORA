import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { authorizeAiRequest } from "@/lib/ai/auth";
import { extractPaymentWithGemini, isGoogleAiConfigured } from "@/lib/ai/gemini";
import { getLagosTodayISO } from "@/lib/dates";
import { reportError } from "@/lib/monitoring";

const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_BASE64_LENGTH = 3 * 1024 * 1024; // ~2.2 MB of image bytes

interface ExtractPaymentBody {
  imageBase64?: unknown;
  mimeType?: unknown;
}

/**
 * Reads the payment details from a receipt screenshot the owner chose.
 * Extraction only: nothing is written to the database here. The server
 * computes the image fingerprint so clients cannot bypass duplicate detection,
 * and evidence is only stored after the owner confirms the payment
 * (recordCapturedPaymentAction).
 */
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

  const mimeType =
    typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : "";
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
  if (!rawBase64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64)) {
    return NextResponse.json(
      { error: "That image could not be read. Please try another screenshot." },
      { status: 400 }
    );
  }
  if (rawBase64.length > MAX_BASE64_LENGTH) {
    return NextResponse.json(
      { error: "That screenshot is too large. Please choose a smaller image." },
      { status: 413 }
    );
  }

  // Server-computed fingerprint: clients cannot bypass duplicate detection.
  const bytes = Buffer.from(rawBase64, "base64");
  if (bytes.length === 0) {
    return NextResponse.json(
      { error: "That image could not be read. Please try another screenshot." },
      { status: 400 }
    );
  }
  const imageHash = crypto.createHash("sha256").update(bytes).digest("hex");

  try {
    const extraction = {
      ...(await extractPaymentWithGemini({
        imageBase64: rawBase64,
        mimeType,
        todayLagos: getLagosTodayISO(),
      })),
      imageHash,
    };
    return NextResponse.json({ extraction });
  } catch (error) {
    reportError(error, { source: "ai-payment-extract" });
    return NextResponse.json(
      {
        error:
          "We couldn't read that screenshot. Please try a clearer image, or enter the details yourself.",
      },
      { status: 502 }
    );
  }
}
