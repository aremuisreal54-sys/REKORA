import { NextResponse } from "next/server";
import { isGoogleAiConfigured } from "@/lib/ai/gemini";
import { getConfiguredSmsProvider } from "@/lib/sms/providers";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function GET() {
  const supabaseConfigured = isSupabaseConfigured();
  const smsProvider = getConfiguredSmsProvider();
  const smsHookConfigured = Boolean(process.env.SUPABASE_AUTH_HOOK_SECRET?.trim());

  return NextResponse.json({
    ok: true,
    service: "rekora",
    mode: supabaseConfigured ? "supabase" : "demo",
    auth: {
      phoneOtp: true,
      emailFallback: true,
      smsProvider,
      smsHookConfigured,
    },
    ai: {
      provider: "google-gemini",
      configured: isGoogleAiConfigured(),
    },
    timezone: "Africa/Lagos",
  });
}
