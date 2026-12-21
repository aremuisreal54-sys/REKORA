import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { sanitizeNextPath } from "@/lib/auth/redirect";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const EMAIL_OTP_TYPES: EmailOtpType[] = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
];

function isEmailOtpType(value: string | null): value is EmailOtpType {
  return Boolean(value && (EMAIL_OTP_TYPES as string[]).includes(value));
}

function mapCallbackError(
  error: string,
  errorCode: string,
  description: string
): string {
  const lower = `${error} ${errorCode} ${description}`.toLowerCase();
  if (
    lower.includes("expired") ||
    lower.includes("otp_expired") ||
    lower.includes("invalid")
  ) {
    return "link_expired";
  }
  if (lower.includes("provider") || lower.includes("not enabled")) {
    return "google_unavailable";
  }
  if (
    lower.includes("cancel") ||
    lower.includes("denied") ||
    lower.includes("access_denied")
  ) {
    return "google_cancelled";
  }
  return "auth_callback_failed";
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const { searchParams } = requestUrl;
  const origin = requestUrl.origin;
  const next = sanitizeNextPath(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const authError = searchParams.get("error") ?? searchParams.get("error_code");
  const errorCode = searchParams.get("error_code") ?? "";
  const errorDescription = searchParams.get("error_description") ?? "";

  if (authError) {
    const reason = mapCallbackError(authError, errorCode, errorDescription);
    return NextResponse.redirect(
      new URL(`/sign-in?error=${reason}`, origin)
    );
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(new URL("/", origin));
  }

  let authenticated = false;

  if (code || (tokenHash && isEmailOtpType(type))) {
    const supabase = await createSupabaseServerClient();

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      authenticated = !error;
    } else if (tokenHash && isEmailOtpType(type)) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type,
      });
      authenticated = !error;
    }

    if (authenticated) {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const { data: existingBusiness } = await supabase
          .from("businesses")
          .select("id")
          .eq("owner_id", user.id)
          .maybeSingle();

        if (!existingBusiness) {
          await supabase.from("businesses").insert({ owner_id: user.id });
        }
      }

      return NextResponse.redirect(new URL(next, origin));
    }
  }

  return NextResponse.redirect(
    new URL("/sign-in?error=auth_callback_failed", origin)
  );
}
