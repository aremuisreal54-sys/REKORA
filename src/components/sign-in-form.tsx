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

function friendlyAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many tries right now. Please wait a minute and try again.";
  }
  if (lower.includes("expired") || lower.includes("invalid")) {
    return "That code didn't match or has expired. Please check it or request a new one.";
  }
  return "That didn't work. Please check what you entered and try again.";
}

export function SignInForm({
  supabaseConfigured,
  initialError,
}: {
  supabaseConfigured: boolean;
  initialError?: string;
}) {
  const router = useRouter();
  const [channel, setChannel] = useState<"phone" | "email">("phone");
  const [identifier, setIdentifier] = useState("");
  const [normalizedTarget, setNormalizedTarget] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [step, setStep] = useState<"request" | "verify">("request");
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initialError ? "Your sign-in link expired. Please request a fresh code." : null
  );
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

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

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: authError } =
        targetChannel === "phone"
          ? await supabase.auth.signInWithOtp({ phone: target })
          : await supabase.auth.signInWithOtp({
              email: target,
              options: {
                emailRedirectTo: `${window.location.origin}/auth/callback`,
              },
            });

      if (authError) {
        reportError(new Error(authError.message), {
          source: "sign-in-otp",
          channel: targetChannel,
        });
        setError(friendlyAuthError(authError.message));
      } else {
        setNormalizedTarget(target);
        setStep("verify");
        setCooldown(RESEND_COOLDOWN_SECONDS);
        setMessage(
          targetChannel === "phone"
            ? `We sent a 6-digit code to ${formatNigerianPhoneForDisplay(target)}.`
            : `We sent a 6-digit code to ${target}.`
        );
      }
    } catch (err) {
      reportError(err, { source: "sign-in-otp-exception", channel: targetChannel });
      setError("Could not send code right now. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestCode(e: React.FormEvent) {
    e.preventDefault();
    await dispatchOtp(channel, identifier);
  }

  async function handleVerifyCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const code = otpCode.replace(/\s+/g, "").trim();
    if (!/^\d{6}$/.test(code)) {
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
        reportError(new Error(verifyError.message), { source: "sign-in-verify" });
        setError(friendlyAuthError(verifyError.message));
      } else {
        router.push("/");
        router.refresh();
      }
    } catch (err) {
      reportError(err, { source: "sign-in-verify-exception" });
      setError("Could not verify that code. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-white p-5 shadow-xs">
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#f3f7f5] p-1">
        <button
          type="button"
          onClick={() => {
            setChannel("phone");
            setStep("request");
            setError(null);
            setMessage(null);
          }}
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
          onClick={() => {
            setChannel("email");
            setStep("request");
            setError(null);
            setMessage(null);
          }}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            channel === "email"
              ? "bg-white text-charcoal shadow-xs"
              : "text-muted"
          }`}
        >
          Email (fallback)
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
                className="w-full px-3.5 py-3 text-base text-charcoal outline-none"
              />
            </div>
            {channel === "phone" && (
              <p className="mt-1 text-[11px] text-muted">
                We&apos;ll send a one-time code by SMS. No password needed.
              </p>
            )}
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark disabled:opacity-60"
          >
            {loading ? "Sending code..." : "Send sign-in code"}
          </button>

          {channel === "phone" && (
            <button
              type="button"
              onClick={() => {
                setChannel("email");
                setIdentifier("");
                setError(null);
              }}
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
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              placeholder="123456"
              className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-3 text-center text-lg font-bold tracking-[0.35em] text-charcoal outline-none focus:border-forest"
            />
          </div>

          {error && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark disabled:opacity-60"
          >
            {loading ? "Checking code..." : "Sign in"}
          </button>

          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={cooldown > 0 || loading}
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
              }}
              className="font-semibold text-muted hover:text-charcoal"
            >
              Change {channel === "phone" ? "number" : "email"}
            </button>
          </div>

          {channel === "phone" && (
            <button
              type="button"
              onClick={() => {
                setChannel("email");
                setStep("request");
                setIdentifier("");
                setOtpCode("");
                setError(null);
                setMessage(null);
              }}
              className="w-full border-t border-border pt-3 text-center text-xs font-semibold text-forest hover:underline"
            >
              Code didn&apos;t arrive? Try email instead
            </button>
          )}
        </form>
      )}

      <p className="border-t border-border pt-3 text-[11px] leading-relaxed text-muted">
        Privacy note: Your records belong only to you. REKORA stores your customers and sales privately and never asks for bank passwords or card numbers.
      </p>
    </div>
  );
}
