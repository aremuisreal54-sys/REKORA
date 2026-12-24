"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  ScanLine,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  addPaymentAction,
  deletePaymentEvidenceAction,
  getAssistantContextAction,
  updatePaymentEvidenceAction,
} from "@/app/actions";
import { paymentMethodLabel } from "@/lib/activity";
import {
  buildPaymentDraftQuestions,
  type PaymentExtraction,
} from "@/lib/ai/payment-draft";
import type { AssistantSettings } from "@/lib/assistant-settings";
import { formatCalendarDate, getLagosTodayISO } from "@/lib/dates";
import { formatKoboAsNaira, koboToNairaInputString, parseNairaInputToKobo } from "@/lib/money";
import type { PaymentMethod } from "@/lib/types";

export interface PaymentCaptureInitialImage {
  base64: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
}

type AssistantContext = Awaited<ReturnType<typeof getAssistantContextAction>>;
type CandidateOrder = AssistantContext["openSales"][number];

type Phase =
  | "consent"
  | "choose"
  | "processing"
  | "review"
  | "duplicate"
  | "saved";

const METHODS: PaymentMethod[] = ["transfer", "cash", "other"];
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function newRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `capture-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read that image."));
    reader.readAsDataURL(file);
  });
}

export function PaymentCaptureSheet({
  open,
  onClose,
  settings,
  onEnableCapture,
  initialImage,
  onInitialImageHandled,
}: {
  open: boolean;
  onClose: () => void;
  settings: AssistantSettings;
  onEnableCapture: () => void;
  initialImage?: PaymentCaptureInitialImage | null;
  onInitialImageHandled?: () => void;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [phase, setPhase] = useState<Phase>("choose");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [extraction, setExtraction] = useState<PaymentExtraction | null>(null);
  const [evidenceId, setEvidenceId] = useState<string | null>(null);
  const [duplicateMessage, setDuplicateMessage] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedSummary, setSavedSummary] = useState<string | null>(null);
  const [candidateOrders, setCandidateOrders] = useState<CandidateOrder[]>([]);

  // Editable confirmation fields.
  const [amountNaira, setAmountNaira] = useState("");
  const [paidOn, setPaidOn] = useState(getLagosTodayISO());
  const [counterparty, setCounterparty] = useState("");
  const [reference, setReference] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [selectedSaleId, setSelectedSaleId] = useState("");
  const [confirmedReceived, setConfirmedReceived] = useState(false);

  const reset = useCallback(() => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPhase("choose");
    setExtraction(null);
    setEvidenceId(null);
    setDuplicateMessage(null);
    setWarning(null);
    setError(null);
    setSaving(false);
    setSavedSummary(null);
    setCandidateOrders([]);
    setAmountNaira("");
    setPaidOn(getLagosTodayISO());
    setCounterparty("");
    setReference("");
    setMethod("transfer");
    setSelectedSaleId("");
    setConfirmedReceived(false);
  }, [previewUrl]);

  useEffect(() => {
    if (!open) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  const applyExtraction = useCallback(
    (data: PaymentExtraction) => {
      setExtraction(data);
      setAmountNaira(
        data.amountKobo !== null ? koboToNairaInputString(data.amountKobo) : ""
      );
      setPaidOn(data.paidOn ?? getLagosTodayISO());
      setCounterparty(data.counterparty ?? "");
      setReference(data.reference ?? "");
      setMethod(
        data.provider?.toLowerCase().includes("opay") ||
          data.provider?.toLowerCase().includes("moniepoint") ||
          data.provider?.toLowerCase().includes("transfer")
          ? "transfer"
          : "transfer"
      );
      setConfirmedReceived(data.direction === "received" && data.status === "successful");
      setWarning(
        [
          ...buildPaymentDraftQuestions(data),
          data.unconfirmedFields.length > 0
            ? `Please double-check: ${data.unconfirmedFields.join(", ")}.`
            : null,
        ]
          .filter(Boolean)
          .join(" ")
      );
    },
    []
  );

  const extractImage = useCallback(
    async (base64: string, mimeType: string, objectUrl?: string) => {
      setError(null);
      setWarning(null);
      setDuplicateMessage(null);
      setPhase("processing");

      try {
        const [context, response] = await Promise.all([
          getAssistantContextAction(),
          fetch("/api/ai/extract-payment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imageBase64: base64, mimeType }),
          }),
        ]);
        setCandidateOrders(context.openSales);

        const data = (await response.json()) as {
          extraction?: PaymentExtraction;
          duplicate?: string | null;
          evidenceId?: string | null;
          error?: string;
        };

        if (!response.ok) {
          // Clear recovery: the user can still enter the payment manually.
          setWarning(
            data.error ??
              "We couldn't read that screenshot automatically. Enter the details yourself below."
          );
          applyExtraction({
            direction: "unknown",
            amountKobo: null,
            paidOn: null,
            reference: null,
            counterparty: null,
            description: null,
            provider: null,
            status: "unknown",
            confidence: 0,
            unconfirmedFields: ["amount", "direction", "status", "date"],
            needsVerification: true,
            source: "manual",
            imageHash: null,
          });
          setPhase("review");
          return;
        }

        if (data.extraction) applyExtraction(data.extraction);
        setEvidenceId(data.evidenceId ?? null);

        if (data.duplicate) {
          setDuplicateMessage(data.duplicate);
          setPhase("duplicate");
          return;
        }
        setPhase("review");
      } catch {
        setWarning("We couldn't reach the server. You can still enter the payment manually.");
        applyExtraction({
          direction: "unknown",
          amountKobo: null,
          paidOn: null,
          reference: null,
          counterparty: null,
          description: null,
          provider: null,
          status: "unknown",
          confidence: 0,
          unconfirmedFields: ["amount", "direction", "status", "date"],
          needsVerification: true,
          source: "manual",
          imageHash: null,
        });
        setPhase("review");
      }

      // Keep the preview until the user leaves the review screen.
      if (objectUrl) setPreviewUrl(objectUrl);
    },
    [applyExtraction]
  );

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      if (!ALLOWED_TYPES.has(file.type)) {
        setError("Please choose a JPEG, PNG or WebP payment screenshot.");
        return;
      }
      if (file.size > 4.5 * 1024 * 1024) {
        setError("That image is too large. Please choose one under 4.5 MB.");
        return;
      }
      const objectUrl = URL.createObjectURL(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(objectUrl);
      try {
        const base64 = await fileToBase64(file);
        await extractImage(base64, file.type, objectUrl);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not read that image.");
        setPhase("choose");
      }
    },
    [extractImage, previewUrl]
  );

  // Handle a screenshot shared to REKORA via the PWA share target.
  useEffect(() => {
    if (!open || !initialImage || !settings.paymentCaptureEnabled) return;
    const objectUrl = `data:${initialImage.mimeType};base64,${initialImage.base64}`;
    setPreviewUrl(objectUrl);
    void extractImage(initialImage.base64, initialImage.mimeType);
    onInitialImageHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialImage, settings.paymentCaptureEnabled]);

  const parsedAmountKobo =
    amountNaira.trim() === "" ? null : parseNairaInputToKobo(amountNaira);

  const matchingOrders = candidateOrders.filter(
    (order) =>
      !counterparty.trim() ||
      order.customerName.toLowerCase().includes(counterparty.trim().toLowerCase()) ||
      counterparty.trim().toLowerCase().includes(order.customerName.toLowerCase())
  );
  const ordersToShow = matchingOrders.length > 0 ? matchingOrders : candidateOrders;

  const blockingError = (() => {
    if (parsedAmountKobo === null || parsedAmountKobo <= 0) {
      return "Enter the amount received on the receipt.";
    }
    if (!confirmedReceived) {
      return "Confirm this is money received into your business (not money you sent).";
    }
    if (extraction?.status === "failed") {
      return "This receipt shows a failed payment. Do not record it as received.";
    }
    if (!selectedSaleId) {
      return "Choose which open order to apply this payment to. REKORA never guesses.";
    }
    return null;
  })();

  const handleConfirm = async () => {
    if (blockingError || saving) return;
    setSaving(true);
    setError(null);
    const clientRequestId = newRequestId();
    try {
      const result = await addPaymentAction({
        saleId: selectedSaleId,
        amountKobo: parsedAmountKobo!,
        paidOn,
        method,
        note: reference.trim()
          ? `Receipt ref ${reference.trim()}${counterparty.trim() ? ` · ${counterparty.trim()}` : ""}`
          : counterparty.trim() || null,
        clientRequestId,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      if (evidenceId) {
        await updatePaymentEvidenceAction({
          id: evidenceId,
          status: "confirmed",
          paymentId: result.data.id,
        });
      }
      setSavedSummary(
        `Recorded ${formatKoboAsNaira(parsedAmountKobo!)} for ${
          result.data.customer_name
        }. Remaining on this order: ${formatKoboAsNaira(result.data.balance_kobo)}.`
      );
      setPhase("saved");
      router.refresh();
    } catch {
      setError("Not saved yet. Check your connection and tap Confirm & save again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDiscardEvidence = async () => {
    if (evidenceId) {
      try {
        await deletePaymentEvidenceAction(evidenceId);
      } catch {
        setError("Could not delete the draft evidence on the server. Please try again.");
        return;
      }
    }
    onClose();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Import a payment receipt"
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
    >
      <button
        type="button"
        aria-label="Close payment capture"
        onClick={onClose}
        className="absolute inset-0 h-full w-full bg-charcoal/40 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[90vh] sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <ScanLine className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="font-heading text-base font-bold text-charcoal">
                Smart payment capture
              </h2>
              <p className="mt-0.5 text-[11px] text-muted">
                Share, import or upload a receipt. You confirm before saving.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted transition hover:bg-mint-soft hover:text-charcoal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {error && (
            <p
              role="alert"
              className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
            >
              {error}
            </p>
          )}

          {phase === "consent" || !settings.paymentCaptureEnabled ? (
            <div className="space-y-4 py-3">
              <div className="rounded-2xl border border-border bg-[#f8fbf9] p-4">
                <div className="flex items-center gap-2 text-forest">
                  <ShieldCheck className="h-5 w-5" />
                  <h3 className="font-heading text-sm font-bold text-charcoal">
                    Your consent comes first
                  </h3>
                </div>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted">
                  <li>
                    REKORA reads <strong className="text-charcoal">only the screenshot you choose to share or import</strong>. We never capture other apps or your screen in the background.
                  </li>
                  <li>
                    The image is sent to our AI reader to extract the amount, date and reference. <strong className="text-charcoal">Raw screenshots are not stored</strong> — only a safety fingerprint and the fields you confirm.
                  </li>
                  <li>
                    Nothing is recorded as a payment until you check the details and tap Confirm &amp; save. You can turn this off and delete evidence anytime in Help.
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={onEnableCapture}
                className="w-full rounded-xl bg-forest px-4 py-3.5 text-sm font-bold text-white transition hover:bg-forest-dark"
              >
                Turn on payment capture
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal"
              >
                Not now
              </button>
            </div>
          ) : phase === "saved" ? (
            <div className="space-y-4 py-6 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-mint-soft text-forest">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <div>
                <h3 className="font-heading text-xl font-bold text-charcoal">
                  Payment recorded
                </h3>
                <p className="mt-1.5 text-sm text-muted">{savedSummary}</p>
              </div>
              <button
                type="button"
                onClick={reset}
                className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white"
              >
                Import another receipt
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal"
              >
                Done
              </button>
            </div>
          ) : phase === "processing" ? (
            <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              {previewUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="Selected payment receipt"
                  className="max-h-44 rounded-xl border border-border object-contain"
                />
              )}
              <span className="flex h-12 w-12 animate-pulse items-center justify-center rounded-full bg-mint-soft text-forest">
                <ScanLine className="h-6 w-6" />
              </span>
              <p className="font-heading text-base font-bold text-charcoal">
                Reading your receipt...
              </p>
              <p className="text-xs text-muted">
                Checking the amount, reference and duplicate records.
              </p>
            </div>
          ) : phase === "duplicate" ? (
            <div className="space-y-4 py-4">
              <div className="rounded-2xl border border-amber-200 bg-cream p-4">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                  <div>
                    <h3 className="font-heading text-sm font-bold text-charcoal">
                      Already imported
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-charcoal">
                      {duplicateMessage} We didn&apos;t save a duplicate payment.
                    </p>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={reset}
                className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white"
              >
                Try another screenshot
              </button>
              <button
                type="button"
                onClick={() => void handleDiscardEvidence()}
                className="w-full rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal"
              >
                Delete this draft evidence
              </button>
            </div>
          ) : phase === "choose" ? (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void handleFile(file);
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-forest/35 bg-[#f8fbf9] px-4 py-9 text-center transition hover:border-forest hover:bg-mint-soft/40"
              >
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-mint-soft text-forest">
                  <ImagePlus className="h-7 w-7" />
                </span>
                <span className="font-heading text-sm font-bold text-charcoal">
                  Choose a payment screenshot
                </span>
                <span className="max-w-xs text-xs leading-relaxed text-muted">
                  From your gallery or files. On Android, you can also share a
                  screenshot directly to REKORA from another app.
                </span>
              </button>

              <div className="rounded-xl bg-cream px-3.5 py-3 text-[11px] leading-relaxed text-charcoal">
                <strong className="font-semibold">What this can and can&apos;t do:</strong>{" "}
                REKORA works within your phone&apos;s normal sharing and file
                permissions. It cannot silently read another app&apos;s screen or
                capture payments in the background.
                {settings.shakeAssistEnabled
                  ? " Shake assist works only while REKORA is open on screen."
                  : ""}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-muted"
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {warning && (
                <p className="rounded-xl bg-cream px-3 py-2.5 text-xs leading-relaxed text-charcoal">
                  {warning}
                </p>
              )}

              <div className="rounded-2xl border border-border bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-forest">
                      Payment to confirm
                    </p>
                    <h3 className="mt-0.5 font-heading text-lg font-bold text-charcoal">
                      Check before saving
                    </h3>
                  </div>
                  <span className="rounded-full bg-mint-soft px-2.5 py-1 text-[10px] font-semibold text-forest">
                    {extraction?.source === "gemini" ? "AI draft" : "Manual entry"}
                  </span>
                </div>

                {previewUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt="Selected payment receipt"
                    className="mt-3 max-h-40 w-full rounded-xl border border-border object-contain"
                  />
                )}

                <div className="mt-4 space-y-3">
                  <label className="block text-xs font-semibold text-charcoal">
                    Amount received (₦)
                    <input
                      type="text"
                      inputMode="numeric"
                      value={amountNaira}
                      onChange={(e) => setAmountNaira(e.target.value)}
                      placeholder="0"
                      className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs font-semibold text-charcoal">
                      Date
                      <input
                        type="date"
                        value={paidOn}
                        onChange={(e) => setPaidOn(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-charcoal">
                      Method
                      <select
                        value={method}
                        onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                        className="mt-1 w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                      >
                        {METHODS.map((m) => (
                          <option key={m} value={m}>
                            {paymentMethodLabel(m)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-xs font-semibold text-charcoal">
                      Sender / customer
                      <input
                        type="text"
                        value={counterparty}
                        onChange={(e) => setCounterparty(e.target.value)}
                        placeholder="Optional"
                        className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-charcoal">
                      Reference
                      <input
                        type="text"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        placeholder="Optional"
                        className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                      />
                    </label>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-charcoal">
                      Apply to an open order
                    </p>
                    {ordersToShow.length === 0 ? (
                      <p className="rounded-xl bg-cream px-3 py-2.5 text-xs text-charcoal">
                        There are no open orders yet. Record the sale first, then
                        apply this payment to it.
                      </p>
                    ) : (
                      <div className="max-h-44 space-y-1.5 overflow-y-auto">
                        {ordersToShow.map((order) => (
                          <button
                            key={order.id}
                            type="button"
                            onClick={() => setSelectedSaleId(order.id)}
                            className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                              selectedSaleId === order.id
                                ? "border-forest bg-mint-soft"
                                : "border-border bg-white hover:border-forest/40"
                            }`}
                          >
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-charcoal">
                                {order.customerName} · {order.description}
                              </span>
                              <span className="text-muted">
                                {formatCalendarDate(order.saleDate)}
                              </span>
                            </span>
                            <span className="shrink-0 font-bold text-amber-700">
                              {formatKoboAsNaira(order.balanceKobo)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl bg-[#f8fbf9] p-3 text-xs leading-relaxed text-charcoal">
                    <input
                      type="checkbox"
                      checked={confirmedReceived}
                      onChange={(e) => setConfirmedReceived(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#176B52]"
                    />
                    <span>
                      I confirm this is money <strong>received</strong> into my
                      business and the money has actually arrived.
                    </span>
                  </label>
                </div>

                {blockingError && (
                  <p className="mt-3 rounded-xl bg-cream px-3 py-2 text-xs font-medium text-charcoal">
                    {blockingError}
                  </p>
                )}

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDiscardEvidence()}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-border px-3 py-3 text-xs font-semibold text-muted hover:bg-rose-50 hover:text-rose-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                  <button
                    type="button"
                    disabled={saving || Boolean(blockingError)}
                    onClick={() => void handleConfirm()}
                    className="flex-1 rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark disabled:opacity-50"
                  >
                    {saving ? "Saving..." : "Confirm & save"}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={reset}
                className="w-full text-center text-xs font-semibold text-forest hover:underline"
              >
                Choose a different screenshot
              </button>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between border-t border-border bg-[#f8fbf9] px-5 py-2.5 text-[11px] text-muted">
          <span>
            {phase === "processing"
              ? "Reading receipt"
              : phase === "review"
              ? "Ready for confirmation"
              : "Private to your business"}
          </span>
          <span>Nothing saved without you</span>
        </div>
      </div>
    </div>
  );
}
