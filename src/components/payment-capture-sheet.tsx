"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  ScanLine,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  checkReceiptDuplicateAction,
  getAssistantContextAction,
  listRefundableSalesAction,
  recordCapturedPaymentAction,
} from "@/app/actions";
import { paymentMethodLabel } from "@/lib/activity";
import {
  buildPaymentDraftQuestions,
  counterpartyForDirection,
  type PaymentExtraction,
} from "@/lib/ai/payment-draft";
import type { AssistantSettings } from "@/lib/assistant-settings";
import { formatCalendarDate, getLagosTodayISO } from "@/lib/dates";
import {
  formatKoboAsNaira,
  koboToNairaInputString,
  parseNairaInputToKobo,
} from "@/lib/money";
import { prepareReceiptImage, useObjectUrl } from "@/lib/receipt-image";
import type { AssistantOpenSale, PaymentMethod } from "@/lib/types";

type Direction = "received" | "sent";
type Phase = "consent" | "choose" | "processing" | "review" | "duplicate" | "saved";
type DuplicateCheck = "checking" | "clear" | "blocked" | "failed";

const METHODS: PaymentMethod[] = ["transfer", "cash", "other"];

function newRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `capture-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const EMPTY_EXTRACTION: PaymentExtraction = {
  direction: "unknown",
  amountKobo: null,
  paidOn: null,
  reference: null,
  sender: null,
  recipient: null,
  counterparty: null,
  description: null,
  provider: null,
  status: "unknown",
  confidence: 0,
  unconfirmedFields: ["amount", "direction", "status", "date"],
  needsVerification: true,
  source: "manual",
  imageHash: null,
};

/**
 * Smart payment capture: import (or receive) a payment screenshot, read it with
 * AI, and let the owner confirm a payment received or a refund sent.
 *
 * Guarantees:
 *  - nothing is written to the database until "Confirm & save" succeeds;
 *  - the image is downscaled on the device and never stored by REKORA;
 *  - the same screenshot cannot be recorded twice (duplicate check + claim);
 *  - a retry after a lost connection reuses the same request id.
 */
export function PaymentCaptureSheet({
  open,
  onClose,
  settings,
  onEnableCapture,
  initialFile,
  onInitialFileHandled,
  notice,
}: {
  open: boolean;
  onClose: () => void;
  settings: AssistantSettings;
  onEnableCapture: () => void;
  initialFile?: File | null;
  onInitialFileHandled?: () => void;
  /** One-off explanation (e.g. why a shared item could not be opened). */
  notice?: string | null;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const preview = useObjectUrl();

  const [phase, setPhase] = useState<Phase>("choose");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [extraction, setExtraction] = useState<PaymentExtraction | null>(null);
  const [direction, setDirection] = useState<Direction>("received");
  const [openOrders, setOpenOrders] = useState<AssistantOpenSale[]>([]);
  const [refundableOrders, setRefundableOrders] = useState<AssistantOpenSale[]>([]);
  const [duplicateCheck, setDuplicateCheck] = useState<DuplicateCheck>("clear");
  const [duplicateMessage, setDuplicateMessage] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedSummary, setSavedSummary] = useState<string | null>(null);

  // Editable confirmation fields.
  const [amountNaira, setAmountNaira] = useState("");
  const [paidOn, setPaidOn] = useState(getLagosTodayISO());
  const [counterparty, setCounterparty] = useState("");
  // Once the owner types over the name, switching direction must not replace it.
  const [counterpartyEdited, setCounterpartyEdited] = useState(false);
  const [reference, setReference] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [selectedSaleId, setSelectedSaleId] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  // One idempotency key per receipt, reused across retries.
  const clientRequestIdRef = useRef<string>("");

  const reset = useCallback(() => {
    preview.set(null);
    setPhase("choose");
    setPendingFile(null);
    setExtraction(null);
    setDirection("received");
    setOpenOrders([]);
    setRefundableOrders([]);
    setDuplicateCheck("clear");
    setDuplicateMessage(null);
    setWarning(null);
    setError(null);
    setSaving(false);
    setSavedSummary(null);
    setAmountNaira("");
    setPaidOn(getLagosTodayISO());
    setCounterparty("");
    setCounterpartyEdited(false);
    setReference("");
    setMethod("transfer");
    setSelectedSaleId("");
    setConfirmed(false);
    clientRequestIdRef.current = "";
  }, [preview.set]);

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

  const loadOrders = useCallback(async () => {
    const [context, refundable] = await Promise.all([
      getAssistantContextAction(),
      listRefundableSalesAction("", 25),
    ]);
    setOpenOrders(context.openSales);
    setRefundableOrders(
      refundable.map((sale) => ({
        id: sale.id,
        customerName: sale.customer_name,
        description: sale.description,
        balanceKobo: Number(sale.balance_kobo),
        saleDate: sale.sale_date,
      }))
    );
  }, []);

  const checkDuplicate = useCallback(
    async (candidate: PaymentExtraction) => {
      setDuplicateCheck("checking");
      try {
        const { duplicate } = await checkReceiptDuplicateAction({
          imageHash: candidate.imageHash,
          reference: reference.trim() || null,
          amountKobo: parseNairaInputToKobo(amountNaira),
        });
        setDuplicateMessage(duplicate);
        setDuplicateCheck(duplicate ? "blocked" : "clear");
      } catch {
        // Never skip the duplicate check silently: block saving until it runs.
        setDuplicateCheck("failed");
      }
    },
    [amountNaira, reference]
  );

  const applyExtraction = useCallback(
    (data: PaymentExtraction) => {
      setExtraction(data);
      setAmountNaira(
        data.amountKobo !== null ? koboToNairaInputString(data.amountKobo) : ""
      );
      setPaidOn(data.paidOn ?? getLagosTodayISO());
      // A receipt only counts as "sent" when it clearly shows money leaving
      // the owner's account; otherwise it is held as money received and the
      // owner confirms the direction with the buttons below.
      const initialDirection: Direction =
        data.direction === "sent" ? "sent" : "received";
      setDirection(initialDirection);
      setCounterparty(counterpartyForDirection(data, initialDirection) ?? "");
      setCounterpartyEdited(false);
      setReference(data.reference ?? "");
      setConfirmed(false);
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

  const processFile = useCallback(
    async (file: File) => {
      setError(null);
      setWarning(null);
      setDuplicateMessage(null);
      setPhase("processing");
      preview.set(file);

      let prepared: Awaited<ReturnType<typeof prepareReceiptImage>>;
      try {
        prepared = await prepareReceiptImage(file);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not read that image.");
        setPhase("choose");
        return;
      }
      if (!prepared) {
        setError("We couldn't open that image. Please try another screenshot.");
        setPhase("choose");
        return;
      }

      clientRequestIdRef.current = newRequestId();
      const ordersPromise = loadOrders().catch(() => {
        // The order picker will explain that orders could not be loaded.
        return null;
      });

      try {
        const response = await fetch("/api/ai/extract-payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            imageBase64: prepared.base64,
            mimeType: prepared.mimeType,
          }),
        });
        const data = (await response.json()) as {
          extraction?: PaymentExtraction;
          error?: string;
        };

        await ordersPromise;

        if (!response.ok || !data.extraction) {
          // Clear recovery: the owner can still type the payment in.
          setWarning(
            `${
              data.error ??
              "We couldn't read that screenshot automatically."
            } You can enter the details yourself below.`
          );
          applyExtraction(EMPTY_EXTRACTION);
          setDuplicateCheck("clear");
          setPhase("review");
          return;
        }

        applyExtraction(data.extraction);
        setPhase("review");
        await checkDuplicate(data.extraction);
      } catch {
        await ordersPromise.catch(() => undefined);
        setWarning(
          "We couldn't reach the server to read this receipt. You can enter the details yourself below, or try again."
        );
        applyExtraction(EMPTY_EXTRACTION);
        setDuplicateCheck("clear");
        setPhase("review");
      }
    },
    [applyExtraction, checkDuplicate, loadOrders, preview.set]
  );

  // A screenshot shared into REKORA arrives as a file and goes through the
  // same import path; consent is asked for first if not given yet.
  useEffect(() => {
    if (open && initialFile) {
      setPendingFile(initialFile);
      onInitialFileHandled?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile]);

  useEffect(() => {
    if (open && pendingFile && settings.paymentCaptureEnabled && phase === "choose") {
      setPendingFile(null);
      void processFile(pendingFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, pendingFile, settings.paymentCaptureEnabled, phase]);

  const parsedAmountKobo =
    amountNaira.trim() === "" ? null : parseNairaInputToKobo(amountNaira);

  const ordersForDirection =
    direction === "sent" ? refundableOrders : openOrders;
  const nameNeedle = counterparty.trim().toLowerCase();
  const matchingOrders = ordersForDirection.filter(
    (order) =>
      !nameNeedle ||
      order.customerName.toLowerCase().includes(nameNeedle) ||
      nameNeedle.includes(order.customerName.toLowerCase())
  );
  const ordersToShow = matchingOrders.length > 0 ? matchingOrders : ordersForDirection;

  const blockingError = (() => {
    if (parsedAmountKobo === null || parsedAmountKobo <= 0) {
      return direction === "sent"
        ? "Enter the amount you sent."
        : "Enter the amount received on the receipt.";
    }
    if (extraction?.status === "failed") {
      return "This receipt shows a failed payment. Do not record it.";
    }
    if (extraction && extraction.imageHash && duplicateCheck === "failed") {
      return "We couldn't check whether this receipt was already recorded, so nothing has been saved. Try the check again.";
    }
    if (!ordersToShow.length) {
      return direction === "sent"
        ? "There is no paid order to refund yet."
        : "There are no open orders yet. Record the sale first, then apply this payment to it.";
    }
    if (!selectedSaleId) {
      return direction === "sent"
        ? "Choose which paid order this refund belongs to. REKORA never guesses."
        : "Choose which open order this payment belongs to. REKORA never guesses.";
    }
    if (!confirmed) {
      return direction === "sent"
        ? "Confirm this is money you sent back to the customer."
        : "Confirm this is money received into your business.";
    }
    if (duplicateCheck === "checking") {
      return "Checking that this receipt hasn't been recorded before...";
    }
    return null;
  })();

  const handleConfirm = async () => {
    if (blockingError || saving || duplicateCheck !== "clear") return;
    setSaving(true);
    setError(null);
    const clientRequestId =
      clientRequestIdRef.current || newRequestId();
    clientRequestIdRef.current = clientRequestId;
    const isRefund = direction === "sent";
    const ref = reference.trim();

    try {
      const result = await recordCapturedPaymentAction({
        saleId: selectedSaleId,
        amountKobo: parsedAmountKobo!,
        paidOn,
        method,
        kind: isRefund ? "refund" : "payment",
        note: ref
          ? `${isRefund ? "Refund" : "Receipt"} ref ${ref}${
              counterparty.trim() ? ` · ${counterparty.trim()}` : ""
            }`
          : counterparty.trim() || null,
        clientRequestId,
        evidence:
          extraction?.imageHash && extraction.source === "gemini"
            ? {
                imageHash: extraction.imageHash,
                mimeType: "image/jpeg",
                extracted: { ...extraction, imageHash: undefined },
                reference: ref || null,
                direction: isRefund ? "sent" : "received",
                provider: extraction.provider,
                amountKobo: parsedAmountKobo!,
                paidOn,
              }
            : null,
      });

      if (!result.ok) {
        if (result.code === "DUPLICATE_WARNING") {
          setDuplicateMessage(result.error);
          setPhase("duplicate");
        } else {
          setError(result.error);
        }
        return;
      }

      const amount = formatKoboAsNaira(parsedAmountKobo!);
      setSavedSummary(
        (isRefund
          ? `Recorded a ${amount} refund to ${result.data.customer_name}.`
          : `Recorded ${amount} received for ${result.data.customer_name}.`) +
          ` Remaining on this order: ${formatKoboAsNaira(result.data.balance_kobo)}.` +
          (extraction?.imageHash && !result.evidenceLinked
            ? " The receipt details couldn't be attached, but your record is saved."
            : "")
      );
      setPhase("saved");
      router.refresh();
    } catch {
      setError(
        "Not saved yet, or the connection dropped while saving. Tap Confirm & save again — it will not record a duplicate."
      );
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const consentNeeded = !settings.paymentCaptureEnabled;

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

          {phase === "consent" || (consentNeeded && phase !== "saved") ? (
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
                    REKORA reads <strong className="text-charcoal">only the screenshot you choose</strong> to share or import. It never captures other apps or your screen in the background.
                  </li>
                  <li>
                    The image is shrunk on your phone and sent to our AI reader to find the amount, date and reference. <strong className="text-charcoal">REKORA does not store the picture.</strong>
                  </li>
                  <li>
                    Nothing is recorded until you check the details and tap <strong className="text-charcoal">Confirm &amp; save</strong>. After that, only a safety fingerprint and the fields you confirmed are kept. You can delete those in Help.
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
              {preview.url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={preview.url}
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
                Finding the amount, reference and who paid. Nothing is saved yet.
              </p>
            </div>
          ) : phase === "duplicate" ? (
            <div className="space-y-4 py-4">
              <div className="rounded-2xl border border-amber-200 bg-cream p-4">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                  <div>
                    <h3 className="font-heading text-sm font-bold text-charcoal">
                      Already recorded
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-charcoal">
                      {duplicateMessage ?? "This screenshot was already used to record a payment."} We didn&apos;t save a duplicate.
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
                onClick={onClose}
                className="w-full rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal"
              >
                Close
              </button>
            </div>
          ) : phase === "choose" ? (
            <div className="space-y-4">
              {notice && (
                <p
                  role="status"
                  className="rounded-xl bg-cream px-3 py-2.5 text-xs leading-relaxed text-charcoal"
                >
                  {notice}
                </p>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void processFile(file);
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
                  screenshot directly to REKORA from your bank or wallet app.
                </span>
              </button>

              <div className="rounded-xl bg-cream px-3.5 py-3 text-[11px] leading-relaxed text-charcoal">
                <strong className="font-semibold">What this can and can&apos;t do:</strong>{" "}
                REKORA uses your phone&apos;s normal sharing and file permissions.
                It cannot silently read another app&apos;s screen or capture
                payments in the background.
                {settings.shakeAssistEnabled
                  ? " Shake works only while REKORA is open on screen."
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

                {preview.url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={preview.url}
                    alt="Selected payment receipt"
                    className="mt-3 max-h-40 w-full rounded-xl border border-border object-contain"
                  />
                )}

                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#f8fbf9] p-1">
                    {(["received", "sent"] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={direction === value}
                        onClick={() => {
                          setDirection(value);
                          setSelectedSaleId("");
                          setConfirmed(false);
                          // The other party of the receipt is the customer
                          // once the owner says the money went the other way.
                          if (extraction && !counterpartyEdited) {
                            setCounterparty(
                              counterpartyForDirection(extraction, value) ?? ""
                            );
                          }
                        }}
                        className={`rounded-lg px-2 py-2 text-xs font-bold transition ${
                          direction === value
                            ? "bg-white text-forest shadow-xs"
                            : "text-muted"
                        }`}
                      >
                        {value === "received" ? "Money received" : "Money I sent"}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] leading-relaxed text-muted">
                    {direction === "sent"
                      ? "Money you sent back to a customer is recorded as a refund on one of their paid orders."
                      : "Money received is recorded as a payment on one of your open orders."}
                  </p>

                  <label className="block text-xs font-semibold text-charcoal">
                    {direction === "sent" ? "Amount sent (₦)" : "Amount received (₦)"}
                    <input
                      type="text"
                      inputMode="numeric"
                      value={amountNaira}
                      onChange={(e) => {
                        setAmountNaira(e.target.value);
                        setConfirmed(false);
                      }}
                      placeholder="0"
                      className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 font-heading text-base font-bold text-charcoal outline-none focus:border-forest"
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
                      {direction === "sent" ? "Sent to" : "Sender / customer"}
                      <input
                        type="text"
                        value={counterparty}
                        onChange={(e) => {
                          setCounterparty(e.target.value);
                          setCounterpartyEdited(true);
                          setSelectedSaleId("");
                        }}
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
                      {direction === "sent"
                        ? "Apply refund to a paid order"
                        : "Apply payment to an open order"}
                    </p>
                    {ordersToShow.length === 0 ? (
                      <p className="rounded-xl bg-cream px-3 py-2.5 text-xs text-charcoal">
                        {direction === "sent"
                          ? "There is no paid order to refund yet."
                          : "There are no open orders yet. Record the sale first, then apply this payment to it."}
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
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#176B52]"
                    />
                    <span>
                      {direction === "sent"
                        ? "I confirm this is money I sent back to this customer, and it has left my account."
                        : "I confirm this is money received into my business and that it has actually arrived."}
                    </span>
                  </label>
                </div>

                {blockingError && (
                  <p className="mt-3 rounded-xl bg-cream px-3 py-2 text-xs font-medium text-charcoal">
                    {blockingError}{" "}
                    {duplicateCheck === "failed" && extraction?.imageHash && (
                      <button
                        type="button"
                        className="font-semibold text-forest hover:underline"
                        onClick={() => {
                          if (extraction) void checkDuplicate(extraction);
                        }}
                      >
                        Try the check again
                      </button>
                    )}
                  </p>
                )}

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      reset();
                      onClose();
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-border px-3 py-3 text-xs font-semibold text-muted hover:bg-rose-50 hover:text-rose-800"
                  >
                    Discard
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
              : phase === "duplicate"
              ? "Needs your attention"
              : "Private to your business"}
          </span>
          <span>Nothing saved without you</span>
        </div>
      </div>
    </div>
  );
}
