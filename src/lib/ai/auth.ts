import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkSlidingWindowLimit } from "@/lib/sms/rate-limit";

export async function authorizeAiRequest(
  request: Request,
  scope: "voice" | "payment"
): Promise<
  | { ok: true; ownerKey: string }
  | { ok: false; status: number; error: string }
> {
  const forwardedFor =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "local-preview";

  let ownerKey = `preview:${forwardedFor}`;

  if (isSupabaseConfigured()) {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    // Never ignore a Supabase auth error (AGENTS.md rule 2).
    if (error) {
      throw new Error(`Auth check failed: ${error.message}`);
    }
    if (!user) {
      return { ok: false, status: 401, error: "Please sign in first." };
    }
    ownerKey = `user:${user.id}`;
  } else if (process.env.NODE_ENV === "production") {
    // No sign-in configured in production: never expose the paid AI endpoints
    // to anonymous traffic (the app falls back to demo mode in this state).
    return {
      ok: false,
      status: 503,
      error: "This feature isn't available until sign-in is configured.",
    };
  }

  const limit = checkSlidingWindowLimit({
    scope: "ip",
    identifier: `ai-${scope}:${ownerKey}`,
    maxRequests: scope === "payment" ? 20 : 40,
    windowMs: 10 * 60 * 1000,
  });

  if (!limit.allowed) {
    return {
      ok: false,
      status: 429,
      error: "Too many requests right now. Please wait a few minutes.",
    };
  }

  return { ok: true, ownerKey };
}
