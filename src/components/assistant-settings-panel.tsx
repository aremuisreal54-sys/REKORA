"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, ScanLine, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import { deletePaymentEvidenceAction } from "@/app/actions";
import type { ShakeSensitivity } from "@/lib/assistant-settings";
import { formatCalendarDate } from "@/lib/dates";
import { formatKoboAsNaira } from "@/lib/money";
import type { PaymentEvidenceRecord } from "@/lib/types";
import { useAssistant } from "./assistant-provider";

const SENSITIVITIES: Array<{ value: ShakeSensitivity; label: string }> = [
  { value: "low", label: "Gentle" },
  { value: "medium", label: "Normal" },
  { value: "high", label: "Sensitive" },
];

export function AssistantSettingsPanel({
  evidence,
}: {
  evidence: PaymentEvidenceRecord[];
}) {
  const router = useRouter();
  const {
    settings,
    updateSettings,
    requestMotionPermission,
    motionPermissionState,
  } = useAssistant();
  const [records, setRecords] = useState(evidence);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [motionMessage, setMotionMessage] = useState<string | null>(null);

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const removed = await deletePaymentEvidenceAction(id);
      if (!removed) {
        setError("That evidence was already removed.");
      } else {
        setRecords((current) => current.filter((item) => item.id !== id));
        router.refresh();
      }
    } catch {
      setError("Could not delete that evidence right now. Please try again.");
    } finally {
      setBusyId(null);
    }
  };

  const handleEnableMotion = async () => {
    const granted = await requestMotionPermission();
    if (!granted) {
      setMotionMessage(
        "Motion access wasn't granted. You can still import receipts using the share or gallery buttons."
      );
      return;
    }
    setMotionMessage(
      "Motion access granted. Shake works only while REKORA is open on screen."
    );
    updateSettings({ shakeAssistEnabled: true });
  };

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-white p-5">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-forest" />
        <h2 className="font-heading text-base font-bold text-charcoal">
          Voice &amp; smart payment capture
        </h2>
      </div>
      <p className="text-xs leading-relaxed text-muted">
        Both features are optional and off until you turn them on. You always
        review an editable draft and confirm before anything is saved.
      </p>

      <div className="space-y-3">
        <label className="flex items-start justify-between gap-3 rounded-xl border border-border p-3.5">
          <span className="flex items-start gap-2.5">
            <Mic className="mt-0.5 h-4.5 w-4.5 shrink-0 text-forest" />
            <span>
              <span className="block text-sm font-semibold text-charcoal">
                Voice assistant
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                Speak sales and payments. Microphone is requested only when you
                tap the mic; REKORA never listens in the background.
              </span>
            </span>
          </span>
          <input
            type="checkbox"
            checked={settings.voiceEnabled}
            onChange={(e) => updateSettings({ voiceEnabled: e.target.checked })}
            aria-label="Enable voice assistant"
            className="mt-1 h-4.5 w-4.5 shrink-0 accent-[#176B52]"
          />
        </label>

        <label className="flex items-start justify-between gap-3 rounded-xl border border-border p-3.5">
          <span className="flex items-start gap-2.5">
            <ScanLine className="mt-0.5 h-4.5 w-4.5 shrink-0 text-forest" />
            <span>
              <span className="block text-sm font-semibold text-charcoal">
                Smart payment capture
              </span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                Share or import a payment screenshot to draft a payment. Raw
                images are not stored; only a fingerprint and confirmed fields.
              </span>
            </span>
          </span>
          <input
            type="checkbox"
            checked={settings.paymentCaptureEnabled}
            onChange={(e) =>
              updateSettings({
                paymentCaptureEnabled: e.target.checked,
                shakeAssistEnabled: e.target.checked
                  ? settings.shakeAssistEnabled
                  : false,
              })
            }
            aria-label="Enable smart payment capture"
            className="mt-1 h-4.5 w-4.5 shrink-0 accent-[#176B52]"
          />
        </label>

        <div
          className={`space-y-2.5 rounded-xl border p-3.5 ${
            settings.paymentCaptureEnabled
              ? "border-border"
              : "border-border bg-[#f8fbf9] opacity-70"
          }`}
        >
          <label className="flex items-start justify-between gap-3">
            <span className="flex items-start gap-2.5">
              <Smartphone className="mt-0.5 h-4.5 w-4.5 shrink-0 text-forest" />
              <span>
                <span className="block text-sm font-semibold text-charcoal">
                  Shake to open receipt import
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                  Works <strong className="text-charcoal">only while REKORA is open</strong>{" "}
                  on screen. It cannot detect shakes in other apps or capture
                  another app&apos;s screen.
                </span>
              </span>
            </span>
            <input
              type="checkbox"
              disabled={!settings.paymentCaptureEnabled}
              checked={settings.shakeAssistEnabled}
              onChange={(e) =>
                updateSettings({ shakeAssistEnabled: e.target.checked })
              }
              aria-label="Enable foreground shake assist"
              className="mt-1 h-4.5 w-4.5 shrink-0 accent-[#176B52]"
            />
          </label>

          {settings.paymentCaptureEnabled &&
            settings.shakeAssistEnabled &&
            motionPermissionState !== "granted" && (
              <button
                type="button"
                onClick={() => void handleEnableMotion()}
                className="rounded-lg bg-mint-soft px-3 py-2 text-xs font-semibold text-forest hover:bg-mint"
              >
                Allow motion sensor on this device
              </button>
            )}

          {motionMessage && (
            <p className="text-[11px] leading-relaxed text-muted">
              {motionMessage}
            </p>
          )}

          {settings.paymentCaptureEnabled && settings.shakeAssistEnabled && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-muted">
                Sensitivity
              </span>
              {SENSITIVITIES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => updateSettings({ shakeSensitivity: item.value })}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    settings.shakeSensitivity === item.value
                      ? "bg-forest text-white"
                      : "border border-border bg-white text-charcoal"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl bg-cream px-3.5 py-3 text-[11px] leading-relaxed text-charcoal">
        <strong className="font-semibold">Platform note:</strong> As an installed
        web app, REKORA uses your phone&apos;s normal share sheet, gallery and
        file picker. We don&apos;t use Android MediaProjection, iOS system
        screen capture, silent screenshots or background listening.
      </div>

      <div className="space-y-2.5 border-t border-border pt-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-charcoal">
            Imported receipt evidence
          </h3>
          <span className="text-[11px] text-muted">{records.length} saved</span>
        </div>
        {error && (
          <p role="alert" className="text-xs font-medium text-rose-800">
            {error}
          </p>
        )}
        {records.length === 0 ? (
          <p className="text-xs text-muted">
            No receipt fingerprints or drafts stored yet.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {records.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-charcoal">
                    {item.amount_kobo !== null
                      ? formatKoboAsNaira(item.amount_kobo)
                      : "Amount not read"}
                    {item.reference ? ` · ${item.reference}` : ""}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    {formatCalendarDate(item.created_at.slice(0, 10))} ·{" "}
                    {item.status}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === item.id}
                  onClick={() => void handleDelete(item.id)}
                  aria-label="Delete receipt evidence"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-semibold text-muted transition hover:bg-rose-50 hover:text-rose-800 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
