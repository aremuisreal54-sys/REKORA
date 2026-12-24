"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { switchDemoOwnerAction } from "@/app/actions";
import { reportError } from "@/lib/monitoring";
import {
  formatNigerianPhoneForDisplay,
  normalizeNigerianPhone,
} from "@/lib/phone";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const RESEND_COOLDOWN_SECONDS = 60;

export type AuthMode = "sign-in" | "create-account";

function friendlyAuthError(
  message: string,
  context: { channel: "phone" | "email"; mode: AuthMode }
): string {
  const lower = message.toLowerCase();

  if (
    lower.includes("rate limit") ||
    lower.includes("too many") ||
    lower.includes("security purposes")
  ) {
    return "Too many tries right now. Please wait a minute and try again.";
  }

  if (
    (lower.includes("provider") &&
      (lower.includes("not enabled") || lower.includes("unsupported"))) ||
    lower.includes("unsupported provider")
  ) {
    return "Google sign-in isn't switched on yet. Please use your phone number or email code for now.";
  }

  if (
    lower.includes("signups not allowed") ||
    (lower.includes("signup") && lower.includes("not allowed")) ||
    lower.includes("user not found") ||
    lower.includes("unable to find")
  ) {
    if (context.mode === "sign-in") {
      const kind = context.channel === "phone" ? "phone number" : "email";
      return `We couldn't find an account with that ${kind}. Choose Create account to start one.`;
    }
    return "We couldn't create that account. Please check what you entered and try again.";
  }

  if (
    lower.includes("expired") ||
    lower.includes("invalid") ||
    lower.includes("token") ||
    lower.includes("otp")
  ) {
    return "That code didn't match or has expired. Please check it or request a new one.";
  }

  return "That didn't work. Please check what you entered and try again.";
}

function initialErrorMessage(code?: string): string | null {
  if (!code) return null;
  if (code === "google_unavailable") {
    return "Google sign-in isn't switched on yet. Please use your phone number or email code for now.";
  }
  if (code === "google_cancelled") {
    return "Google sign-in was cancelled. You can try again or use your phone number.";
  }
  if (code === "link_expired") {
    return "That sign-in link has expired or was already used. Please request a fresh code.";
  }
  return "Your sign-in link expired or didn't work. Please request a fresh code.";
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}

export function SignInForm({
  supabaseConfigured,
  initialError,
  defaultMode = "sign-in",
  googleEnabled = false,
}: {
  supabaseConfigured: boolean;
  initialError?: string;
  defaultMode?: AuthMode;
  googleEnabled?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>(defaultMode);
  const [channel, setChannel] = useState<"phone" | "email">("phone");
  const [identifier, setIdentifier] = useState("");
  const [normalizedTarget, setNormalizedTarget] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [step, setStep] = useState<"request" | "verify">("request");
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initialErrorMessage(initialError)
  );
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  function resetVerification() {
    setStep("request");
    setOtpCode("");
    setError(null);
    setMessage(null);
  }

  function switchMode(nextMode: AuthMode) {
    if (nextMode === mode) return;
    setMode(nextMode);
    resetVerification();
  }

  function switchChannel(nextChannel: "phone" | "email") {
    if (nextChannel === channel) return;
    setChannel(nextChannel);
    setIdentifier("");
    resetVerification();
  }

  if (!supabaseConfigured) {
    async function handlePreviewOwner(e: React.FormEvent) {
      e.preventDefault();
      setError(null);

      const trimmed = identifier.trim();
      if (!trimmed) {
        setError("Enter a phone number or email, or open the seeded demo below.");
        return;
      }

      if (channel === "phone") {
        const normalized = normalizeNigerianPhone(trimmed);
        if (!normalized) {
          setError("Please enter a valid Nigerian phone number (e.g. 0803 412 8890).");
          return;
        }
        setLoading(true);
        await switchDemoOwnerAction(normalized);
        return;
      }

      if (!trimmed.includes("@")) {
        setError("Please enter a valid email address.");
        return;
      }
      setLoading(true);
      await switchDemoOwnerAction(trimmed);
    }

    return (
      <div className="space-y-4 rounded-2xl border border-border bg-white p-5 shadow-xs">
        <div className="rounded-xl bg-mint-soft p-3.5 text-sm text-charcoal">
          <p className="font-semibold text-forest">Local preview mode</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Supabase keys are not set yet. Open the pre-loaded sample shop or sign in with any phone/email to test a separate, empty business account.
          </p>
        </div>

        <form
          action={async () => {
            await switchDemoOwnerAction("owner-demo-001");
          }}
        >
          <button
            type="submit"
            className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark"
          >
            Open sample shop (Adaeze Closet)
          </button>
        </form>

        <div className="relative py-1">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-[11px] uppercase">
            <span className="bg-white px-2 text-muted">Or test another owner</span>
          </div>
        </div>

        <form onSubmit={handlePreviewOwner} className="space-y-3">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f3f7f5] p-1">
            <button
              type="button"
              onClick={() => {
                setChannel("phone");
                setIdentifier("");
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold ${
                channel === "phone" ? "bg-white text-charcoal shadow-xs" : "text-muted"
              }`}
            >
              Phone number
            </button>
            <button
              type="button"
              onClick={() => {
                setChannel("email");
                setIdentifier("");
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold ${
                channel === "email" ? "bg-white text-charcoal shadow-xs" : "text-muted"
              }`}
            >
              Email
            </button>
          </div>

          <input
            type={channel === "phone" ? "tel" : "email"}
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder={
              channel === "phone" ? "0803 412 8890" : "owner2@example.com"
            }
            className="w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-charcoal outline-none focus:border-forest"
          />

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl border border-forest px-4 py-2.5 text-xs font-bold text-forest transition hover:bg-mint-soft disabled:opacity-60"
          >
            {loading ? "Opening account..." : "Continue as this owner"}
          </button>
        </form>
      </div>
    );
  }

  async function dispatchOtp(targetChannel: "phone" | "email", rawValue: string) {
    setError(null);
    setMessage(null);

    const trimmed = rawValue.trim();
    let target = trimmed;

    if (targetChannel === "phone") {
      const normalized = normalizeNigerianPhone(trimmed);
      if (!normalized) {
        setError(
          "Please enter a valid Nigerian phone number (e.g. 0803 412 8890)."
        );
        return;
      }
      target = normalized;
    } else if (!trimmed || !trimmed.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    const shouldCreateUser = mode === "create-account";

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: authError } =
        targetChannel === "phone"
          ? await supabase.auth.signInWithOtp({
              phone: target,
              options: { shouldCreateUser },
            })
          : await supabase.auth.signInWithOtp({
              email: target,
              options: {
                emailRedirectTo: `${window.location.origin}/auth/callback`,
                shouldCreateUser,
              },
            });

      if (authError) {
        reportError(new Error(authError.message), {
          source: "sign-in-otp",
          channel: targetChannel,
          mode,
        });
        setError(friendlyAuthError(authError.message, { channel: targetChannel, mode }));
      } else {
        setNormalizedTarget(target);
        setStep("verify");
        setCooldown(RESEND_COOLDOWN_SECONDS);
        if (targetChannel === "phone") {
          setMessage(
            `We sent a 6-digit code to ${formatNigerianPhoneForDisplay(target)} by SMS.`
          );
        } else {
          setMessage(`We sent a 6-digit code to ${target}.`);
        }
      }
    } catch (err) {
      reportError(err, {
        source: "sign-in-otp-exception",
        channel: targetChannel,
        mode,
      });
      setError("Could not send code right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestCode(e: React.FormEvent) {
    e.preventDefault();
    await dispatchOtp(channel, identifier);
  }

  async function handleGoogleSignIn() {
    setError(null);

    if (!googleEnabled) {
      setError(
        "Google sign-in isn't switched on yet. Please use your phone number or email code for now."
      );
      return;
    }

    setGoogleLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: { prompt: "select_account" },
        },
      });

      if (oauthError) {
        reportError(new Error(oauthError.message), {
          source: "sign-in-google",
        });
        setError(
          friendlyAuthError(oauthError.message, { channel: "email", mode })
        );
        setGoogleLoading(false);
      }
      // On success the browser redirects to Google; keep the button busy.
    } catch (err) {
      reportError(err, { source: "sign-in-google-exception" });
      setError("Could not start Google sign-in right now. Please try again.");
      setGoogleLoading(false);
    }
  }

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const code = otpCode.replace(/\s+/g, "").trim();
    if (!/^\d{6,8}$/.test(code)) {
      setError("Please enter the 6-digit code we sent you.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: verifyError } =
        channel === "phone"
          ? await supabase.auth.verifyOtp({
              phone: normalizedTarget,
              token: code,
              type: "sms",
            })
          : await supabase.auth.verifyOtp({
              email: normalizedTarget,
              token: code,
              type: "email",
            });

      if (verifyError) {
        reportError(new Error(verifyError.message), {
          source: "sign-in-verify",
          mode,
        });
        setError(friendlyAuthError(verifyError.message, { channel, mode }));
      } else {
        router.replace("/");
        router.refresh();
      }
    } catch (err) {
      reportError(err, { source: "sign-in-verify-exception" });
      setError("Could not verify that code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const busy = loading || googleLoading;
  const isCreate = mode === "create-account";

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-white p-5 shadow-xs">
      <div>
        <p className="font-heading text-lg font-bold text-charcoal">
          {isCreate ? "Create your account" : "Welcome back"}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted">
          {isCreate
            ? "Start recording sales, payments and balances in a few taps."
            : "Sign in to open your business records."}
        </p>
      </div>

      <div
        className="grid grid-cols-2 gap-1 rounded-xl bg-[#f3f7f5] p-1"
        role="tablist"
        aria-label="Account"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "sign-in"}
          onClick={() => switchMode("sign-in")}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            mode === "sign-in"
              ? "bg-white text-charcoal shadow-xs"
              : "text-muted hover:text-charcoal"
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "create-account"}
          onClick={() => switchMode("create-account")}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            isCreate
              ? "bg-white text-charcoal shadow-xs"
              : "text-muted hover:text-charcoal"
          }`}
        >
          Create account
        </button>
      </div>

      <div className="space-y-1.5">
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-border bg-white px-4 py-3 text-sm font-semibold text-charcoal transition hover:bg-[#f8fbf9] disabled:opacity-60"
        >
          <GoogleIcon />
          {googleLoading ? "Opening Google..." : "Continue with Google"}
        </button>
        <p className="text-center text-[11px] text-muted">
          Use your Google email — no password needed.
        </p>
      </div>

      <div className="relative py-0.5">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-border" />
        </div>
        <div className="relative flex justify-center text-[10px] font-semibold uppercase tracking-wider">
          <span className="bg-white px-2 text-muted">
            or use {channel === "phone" ? "your phone" : "email"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f3f7f5] p-1">
        <button
          type="button"
          onClick={() => switchChannel("phone")}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            channel === "phone"
              ? "bg-white text-charcoal shadow-xs"
              : "text-muted"
          }`}
        >
          Phone number
        </button>
        <button
          type="button"
          onClick={() => switchChannel("email")}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            channel === "email"
              ? "bg-white text-charcoal shadow-xs"
              : "text-muted"
          }`}
        >
          Email code
        </button>
      </div>

      {step === "request" ? (
        <form onSubmit={handleRequestCode} className="space-y-4">
          <div>
            <label
              htmlFor="sign-in-identifier"
              className="block text-sm font-semibold text-charcoal"
            >
              {channel === "phone" ? "Nigerian phone number" : "Email address"}
            </label>
            <div className="mt-1.5 flex items-center overflow-hidden rounded-xl border border-border focus-within:border-forest">
              {channel === "phone" && (
                <span className="border-r border-border bg-[#f8fbf9] px-3 py-3 text-sm font-semibold text-muted">
                  +234
                </span>
              )}
              <input
                id="sign-in-identifier"
                type={channel === "phone" ? "tel" : "email"}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  channel === "phone" ? "0803 412 8890" : "you@example.com"
                }
                autoComplete={channel === "phone" ? "tel-national" : "email"}
                enterKeyHint="send"
                className="w-full px-3.5 py-3 text-base text-charcoal outline-none"
              />
            </div>
            <p className="mt-1 text-[11px] text-muted">
              {channel === "phone"
                ? "We'll send a 6-digit one-time code by SMS. No password needed."
                : "We'll send a 6-digit one-time code to your inbox. No password needed."}
            </p>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark disabled:opacity-60"
          >
            {loading
              ? "Sending code..."
              : isCreate
                ? "Send code to create account"
                : "Send sign-in code"}
          </button>

          {channel === "phone" && (
            <button
              type="button"
              onClick={() => switchChannel("email")}
              className="w-full text-center text-xs font-semibold text-forest hover:underline"
            >
              No network for SMS? Use email instead
            </button>
          )}
        </form>
      ) : (
        <form onSubmit={handleVerifyCode} className="space-y-4">
          {message && (
            <p className="rounded-xl bg-mint-soft px-3 py-2 text-xs font-medium text-forest">
              {message}
            </p>
          )}
          <div>
            <label
              htmlFor="sign-in-code"
              className="block text-sm font-semibold text-charcoal"
            >
              Enter 6-digit code
            </label>
            <input
              id="sign-in-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={8}
              value={otpCode}
              onChange={(e) =>
                setOtpCode(e.target.value.replace(/[^\d]/g, "").slice(0, 8))
              }
              placeholder="123456"
              className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-3 text-center text-lg font-bold tracking-[0.35em] text-charcoal outline-none focus:border-forest"
            />
            <p className="mt-1 text-[11px] text-muted">
              {channel === "phone"
                ? "Check the SMS on this phone."
                : "Check your inbox and spam folder."}
            </p>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark disabled:opacity-60"
          >
            {loading
              ? "Checking code..."
              : isCreate
                ? "Verify & create account"
                : "Sign in"}
          </button>

          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={cooldown > 0 || busy}
              onClick={() => dispatchOtp(channel, identifier)}
              className="font-semibold text-forest disabled:text-muted"
            >
              {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend code"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("request");
                setOtpCode("");
                setError(null);
                setMessage(null);
              }}
              className="font-semibold text-muted hover:text-charcoal"
            >
              Change {channel === "phone" ? "number" : "email"}
            </button>
          </div>

          {channel === "phone" && (
            <button
              type="button"
              onClick={() => switchChannel("email")}
              className="w-full border-t border-border pt-3 text-center text-xs font-semibold text-forest hover:underline"
            >
              Code didn&apos;t arrive? Try email instead
            </button>
          )}
        </form>
      )}

      <p className="border-t border-border pt-3 text-center text-xs text-muted">
        {isCreate ? "Already have an account?" : "New to REKORA?"}{" "}
        <button
          type="button"
          onClick={() =>
            switchMode(isCreate ? "sign-in" : "create-account")
          }
          className="font-semibold text-forest hover:underline"
        >
          {isCreate ? "Sign in" : "Create account"}
        </button>
      </p>

      <p className="border-t border-border pt-3 text-[11px] leading-relaxed text-muted">
        Privacy note: Your records belong only to you. REKORA stores your customers and sales privately and never asks for bank passwords or card numbers.
      </p>
    </div>
  );
}
