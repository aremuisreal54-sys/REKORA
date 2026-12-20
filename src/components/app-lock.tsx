"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Copy, KeyRound, Lock, LogOut } from "lucide-react";
import { signOutAction } from "@/app/actions";
import {
  APP_LOCK_CHANGE_EVENT,
  clearUnlockedSession,
  disableAppLock,
  enableAppLock,
  hasUnlockedSession,
  isAppLockEnabled,
  isValidPinFormat,
  markAppHidden,
  markUnlocked,
  shouldLockOnResume,
  verifyPin,
  verifyRecoveryCode,
} from "@/lib/app-lock";
import { reportError } from "@/lib/monitoring";
import { RekoraLogo } from "./rekora-logo";

/** Covers the app with a PIN prompt when the lock is on. */
export function AppLockGate({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [locked, setLocked] = useState(false);
  const [mode, setMode] = useState<"pin" | "recovery">("pin");
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState(0);

  const sync = useCallback(() => {
    const on = isAppLockEnabled();
    setEnabled(on);
    if (!on) {
      setLocked(false);
      return;
    }
    if (!hasUnlockedSession()) {
      setLocked(true);
    }
  }, []);

  useEffect(() => {
    sync();
    setReady(true);

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        markAppHidden();
        return;
      }
      if (isAppLockEnabled() && shouldLockOnResume()) {
        clearUnlockedSession();
        setLocked(true);
        setValue("");
        setError(null);
        setMode("pin");
        setAttempts(0);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(APP_LOCK_CHANGE_EVENT, sync);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(APP_LOCK_CHANGE_EVENT, sync);
    };
  }, [sync]);

  async function handleUnlock(event: React.FormEvent) {
    event.preventDefault();
    if (busy || value.trim() === "") return;

    setBusy(true);
    setError(null);

    try {
      const ok =
        mode === "pin"
          ? await verifyPin(value.trim())
          : await verifyRecoveryCode(value.trim());

      if (ok) {
        markUnlocked();
        setLocked(false);
        setValue("");
        setAttempts(0);
        return;
      }

      const nextAttempts = attempts + 1;
      setAttempts(nextAttempts);
      setError(
        mode === "pin"
          ? "That PIN doesn't match. Try again."
          : "That recovery code doesn't match. Try again."
      );
      setValue("");
      if (nextAttempts >= 3) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    } catch (err) {
      reportError(err, { source: "app-lock-unlock" });
      setError("Could not unlock right now. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!ready) {
    return <div className="min-h-screen bg-[#f8fbf9]" aria-hidden="true" />;
  }

  if (!enabled || !locked) {
    return <>{children}</>;
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#f8fbf9] px-4 py-8">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border border-border bg-white p-6 text-center shadow-sm">
        <div className="flex justify-center">
          <RekoraLogo />
        </div>

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-mint-soft text-forest">
          <Lock className="h-6 w-6" />
        </div>

        <div>
          <h1 className="font-heading text-xl font-bold text-charcoal">
            REKORA is locked
          </h1>
          <p className="mt-1 text-sm text-muted">
            Enter your PIN to see your sales and balances.
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3 text-left">
          <label
            htmlFor="app-lock-input"
            className="block text-sm font-semibold text-charcoal"
          >
            {mode === "pin" ? "Your PIN" : "Recovery code"}
          </label>
          <input
            id="app-lock-input"
            autoFocus
            type="password"
            inputMode={mode === "pin" ? "numeric" : "text"}
            autoComplete="off"
            maxLength={mode === "pin" ? 6 : 6}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={mode === "pin" ? "••••" : "ABC123"}
            className="w-full rounded-xl border border-border px-3.5 py-3 text-center text-lg tracking-[0.3em] text-charcoal outline-none focus:border-forest"
          />

          {error && (
            <p className="flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark disabled:opacity-60"
          >
            {busy ? "Unlocking..." : "Unlock"}
          </button>
        </form>

        <div className="space-y-3 text-xs">
          <button
            type="button"
            onClick={() => {
              setMode(mode === "pin" ? "recovery" : "pin");
              setValue("");
              setError(null);
            }}
            className="inline-flex items-center gap-1.5 font-semibold text-forest hover:underline"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {mode === "pin" ? "Using your recovery code?" : "Back to PIN"}
          </button>

          <div className="border-t border-border pt-3">
            <form action={signOutAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 font-semibold text-muted hover:text-charcoal"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out instead
              </button>
            </form>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
              Your records stay safe in your account. Sign back in to use REKORA
              again.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Settings card shown on the Help page. */
export function AppLockSettings() {
  const [enabled, setEnabled] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setEnabled(isAppLockEnabled());
    const sync = () => setEnabled(isAppLockEnabled());
    window.addEventListener(APP_LOCK_CHANGE_EVENT, sync);
    return () => window.removeEventListener(APP_LOCK_CHANGE_EVENT, sync);
  }, []);

  async function handleEnable(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (!isValidPinFormat(pin)) {
      setError("Choose a PIN of 4 to 6 digits.");
      return;
    }
    if (pin !== confirmPin) {
      setError("The two PINs don't match.");
      return;
    }

    setBusy(true);
    try {
      const code = await enableAppLock(pin);
      setRecoveryCode(code);
      setEnabled(true);
      setShowSetup(false);
      setPin("");
      setConfirmPin("");
    } catch (err) {
      reportError(err, { source: "app-lock-enable" });
      setError("Could not turn on app lock. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function handleDisable() {
    disableAppLock();
    setEnabled(false);
    setRecoveryCode(null);
    setShowSetup(false);
    setError(null);
  }

  async function handleCopy() {
    if (!recoveryCode || typeof navigator === "undefined") return;
    try {
      await navigator.clipboard?.writeText(recoveryCode);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-white p-5">
      <div className="flex items-center gap-2">
        <Lock className="h-5 w-5 text-forest" />
        <h2 className="font-heading text-base font-bold text-charcoal">
          App lock
        </h2>
      </div>

      <p className="text-sm leading-relaxed text-muted">
        If someone borrows your phone, they need your PIN to open REKORA. It
        locks after a minute in the background or when you open a new tab.
      </p>

      {enabled && (
        <p className="flex items-center gap-1.5 text-xs font-semibold text-forest">
          <CheckCircle2 className="h-4 w-4" />
          App lock is on
        </p>
      )}

      {error && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
          {error}
        </p>
      )}

      {recoveryCode && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-cream p-4">
          <p className="text-xs font-semibold text-charcoal">
            Save your recovery code now — we only show it once.
          </p>
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-lg font-bold tracking-[0.2em] text-charcoal">
              {recoveryCode}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-2.5 py-1.5 text-[11px] font-semibold text-charcoal hover:bg-mint-soft"
            >
              <Copy className="h-3.5 w-3.5" />
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-muted">
            It unlocks REKORA if you forget your PIN. Keep it somewhere private.
          </p>
        </div>
      )}

      {showSetup ? (
        <form onSubmit={handleEnable} className="space-y-2.5">
          <label
            htmlFor="new-pin"
            className="block text-xs font-semibold text-charcoal"
          >
            {enabled ? "New PIN" : "Choose a PIN"} (4–6 digits)
          </label>
          <input
            id="new-pin"
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            maxLength={6}
            className="w-full rounded-xl border border-border px-3.5 py-2.5 text-base outline-none focus:border-forest"
          />
          <input
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            value={confirmPin}
            onChange={(event) => setConfirmPin(event.target.value)}
            maxLength={6}
            placeholder="Confirm PIN"
            className="w-full rounded-xl border border-border px-3.5 py-2.5 text-base outline-none focus:border-forest"
          />
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowSetup(false);
                setError(null);
              }}
              className="rounded-xl border border-border px-3 py-2.5 text-xs font-semibold text-charcoal"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-forest px-3 py-2.5 text-xs font-bold text-white disabled:opacity-60"
            >
              {busy ? "Saving..." : enabled ? "Change PIN" : "Turn on"}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => {
              setShowSetup(true);
              setError(null);
            }}
            className="rounded-xl bg-forest px-4 py-2.5 text-xs font-bold text-white transition hover:bg-forest-dark"
          >
            {enabled ? "Change PIN" : "Turn on app lock"}
          </button>
          {enabled && (
            <button
              type="button"
              onClick={handleDisable}
              className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal hover:bg-rose-50 hover:text-rose-800"
            >
              Turn off
            </button>
          )}
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-muted">
        This is a screen lock, not encryption. It won&apos;t stop someone with
        full access to the device or browser settings.
      </p>
    </section>
  );
}
