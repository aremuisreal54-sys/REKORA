import { NextResponse } from "next/server";
import { sendOtpEmail, maskEmailForLog } from "@/lib/email/resend";
import { checkSlidingWindowLimit } from "@/lib/sms/rate-limit";
import { verifyStandardWebhookSignature } from "@/lib/sms/webhook";

interface SupabaseSendEmailPayload {
  user?: {
    email?: string;
  };
  email_data?: {
    token?: string;
    token_hash?: string;
    redirect_to?: string;
    email_action_type?: string;
    site_url?: string;
    token_new?: string;
    token_hash_new?: string;
  };
}

const EMAIL_LIMIT = { maxRequests: 5, windowMs: 10 * 60 * 1000 }; // 5 per 10 mins
const IP_LIMIT = { maxRequests: 20, windowMs: 10 * 60 * 1000 }; // 20 per 10 mins

/**
 * Supabase Auth "Send Email" Hook endpoint for self-hosted Next.js deployments.
 * The hosted REKORA project uses the equivalent Supabase Edge Function instead.
 * Uses SEND_EMAIL_HOOK_SECRET, with SUPABASE_AUTH_HOOK_SECRET as a legacy fallback.
 */
export async function POST(request: Request) {
  const hookSecret =
    process.env.SEND_EMAIL_HOOK_SECRET?.trim() ||
    process.env.SUPABASE_AUTH_HOOK_SECRET?.trim();
  const rawBody = await request.text();

  if (!hookSecret) {
    return NextResponse.json(
      { error: "Email hook secret is not configured." },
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

  let payload: SupabaseSendEmailPayload;
  try {
    payload = JSON.parse(rawBody) as SupabaseSendEmailPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const email = payload.user?.email?.trim().toLowerCase();
  const otp = payload.email_data?.token?.trim();
  const emailActionType = payload.email_data?.email_action_type?.trim();

  if (!email || !otp) {
    return NextResponse.json(
      { error: "Missing email address or OTP code." },
      { status: 400 }
    );
  }

  const forwardedFor =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  const ipCheck = checkSlidingWindowLimit({
    scope: "ip",
    identifier: `email:${forwardedFor}`,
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

  const emailCheck = checkSlidingWindowLimit({
    scope: "phone", // reuse scope bucket type; identifier is hashed
    identifier: `email:${email}`,
    ...EMAIL_LIMIT,
  });
  if (!emailCheck.allowed) {
    return NextResponse.json(
      { error: "Too many codes sent to this email. Please wait a few minutes." },
      {
        status: 429,
        headers: { "Retry-After": String(emailCheck.retryAfterSeconds) },
      }
    );
  }

  const result = await sendOtpEmail({ to: email, otp, emailActionType });

  if (!result.ok) {
    console.error("[REKORA email hook] Failed to send OTP email:", {
      email: maskEmailForLog(email),
      error: result.error,
    });
    return NextResponse.json(
      { error: result.error ?? "Failed to send email." },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    provider: result.provider,
  });
}
