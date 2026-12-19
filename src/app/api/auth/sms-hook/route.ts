import { NextResponse } from "next/server";
import { normalizeNigerianPhone } from "@/lib/phone";
import { sendOtpSms } from "@/lib/sms/providers";
import { checkSlidingWindowLimit } from "@/lib/sms/rate-limit";
import { verifyStandardWebhookSignature } from "@/lib/sms/webhook";

interface SupabaseSendSmsPayload {
  user?: {
    phone?: string;
  };
  sms?: {
    otp?: string;
  };
}

const PHONE_LIMIT = { maxRequests: 5, windowMs: 10 * 60 * 1000 }; // 5 per 10 mins
const IP_LIMIT = { maxRequests: 20, windowMs: 10 * 60 * 1000 }; // 20 per 10 mins

/**
 * Supabase Auth "Send SMS" Hook endpoint.
 * Configure this URL in Supabase Dashboard -> Authentication -> Hooks -> Send SMS.
 */
export async function POST(request: Request) {
  const hookSecret = process.env.SUPABASE_AUTH_HOOK_SECRET?.trim();
  const rawBody = await request.text();

  if (!hookSecret) {
    return NextResponse.json(
      { error: "SMS hook secret is not configured." },
      { status: 503 }
    );
  }

  const valid = verifyStandardWebhookSignature({
    secret: hookSecret,
    webhookId: request.headers.get("webhook-id"),
    webhookTimestamp: request.headers.get("webhook-timestamp"),
    webhookSignature: request.headers.get("webhook-signature"),
    rawBody,
  });

  if (!valid) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let payload: SupabaseSendSmsPayload;
  try {
    payload = JSON.parse(rawBody) as SupabaseSendSmsPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const rawPhone = payload.user?.phone?.trim();
  const otp = payload.sms?.otp?.trim();

  if (!rawPhone || !otp) {
    return NextResponse.json(
      { error: "Missing phone number or OTP code." },
      { status: 400 }
    );
  }

  const normalizedPhone = normalizeNigerianPhone(rawPhone) ?? rawPhone;
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  const ipCheck = checkSlidingWindowLimit({
    scope: "ip",
    identifier: forwardedFor,
    ...IP_LIMIT,
  });
  if (!ipCheck.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please wait a bit and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(ipCheck.retryAfterSeconds) },
      }
    );
  }

  const phoneCheck = checkSlidingWindowLimit({
    scope: "phone",
    identifier: normalizedPhone,
    ...PHONE_LIMIT,
  });
  if (!phoneCheck.allowed) {
    return NextResponse.json(
      { error: "Too many codes sent to this number. Try email instead or wait a few minutes." },
      {
        status: 429,
        headers: { "Retry-After": String(phoneCheck.retryAfterSeconds) },
      }
    );
  }

  const result = await sendOtpSms(normalizedPhone, otp);

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error ?? "Failed to send SMS." },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    provider: result.provider,
    fallbackUsed: Boolean(result.fallbackUsed),
  });
}
