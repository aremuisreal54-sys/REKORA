"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Landmark,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import {
  addPaymentAction,
  cancelSaleAction,
  correctSaleAction,
  findPaymentByRequestIdAction,
  reversePaymentAction,
} from "@/app/actions";
import { StatusBadge } from "@/components/status-badge";
import { Avatar } from "@/components/ui/avatar";
import { DuePill } from "@/components/ui/due-pill";
import { paymentMethodLabel } from "@/lib/activity";
import { formatCalendarDate, getLagosTodayISO } from "@/lib/dates";
import { getDueInfo } from "@/lib/due";
import { parseLineItemsFromDescription } from "@/lib/line-items";
import {
  formatKoboAsNaira,
  koboToNairaInputString,
  parseNairaInputToKobo,
} from "@/lib/money";
import type { PaymentMethod, SaleDetail } from "@/lib/types";

function MethodIcon({
  method,
  className,
}: {
  method: PaymentMethod;
  className?: string;
}) {
  if (method === "transfer") return <Landmark className={className} />;
  if (method === "cash") return <Banknote className={className} />;
  return <MoreHorizontal className={className} />;
}

export function SaleDetailClient({ sale }: { sale: SaleDetail }) {
  const router = useRouter();
  const parsedLineItems = parseLineItemsFromDescription(sale.description);

  const [mode, setMode] = useState<
    "view" | "add-payment" | "record-refund" | "correct" | "cancel"
  >("view");
  const [paymentRequestId, setPaymentRequestId] = useState(() =>
    crypto.randomUUID()
  );
  const [amountText, setAmountText] = useState("");
  const [paidOn, setPaidOn] = useState(() => getLagosTodayISO());
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [paymentNote, setPaymentNote] = useState("");

  // T4 cancel-with-refund state
  const [cancelRefundChoice, setCancelRefundChoice] = useState<
    "refund" | "keep"
  >("refund");
  const [cancelRefundText, setCancelRefundText] = useState(() =>
    koboToNairaInputString(sale.paid_kobo)
  );
  const [cancelRefundMethod, setCancelRefundMethod] =
    useState<PaymentMethod>("transfer");
  const [cancelRefundRequestId, setCancelRefundRequestId] = useState(() =>
    crypto.randomUUID()
  );

  const [editDesc, setEditDesc] = useState(sale.description);
  const [editTotalText, setEditTotalText] = useState(() =>
    koboToNairaInputString(sale.total_kobo)
  );
  const [editSaleDate, setEditSaleDate] = useState(sale.sale_date);
  const [editDueDate, setEditDueDate] = useState(sale.due_date ?? "");
  const [editNote, setEditNote] = useState(sale.note ?? "");

  const [busy, setBusy] = useState(false);
  const inFlightRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const parsedPayKobo = parseNairaInputToKobo(amountText);
  const previewNewBalance =
    parsedPayKobo !== null ? sale.balance_kobo - parsedPayKobo : null;
  const previewRemainingPaid =
    parsedPayKobo !== null ? sale.paid_kobo - parsedPayKobo : null;
  const paidPct =
    sale.total_kobo > 0
      ? Math.min(100, Math.round((sale.paid_kobo / sale.total_kobo) * 100))
      : 0;
  const dueInfo = sale.due_date ? getDueInfo(sale.due_date) : null;

  function ensureOnline(): boolean {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError(
        "Not saved yet. You are offline — connect to mobile data or Wi-Fi and try again."
      );
      return false;
    }
    return true;
  }

  async function handleAddPaymentOrRefund(
    e: React.FormEvent,
    kind: "payment" | "refund"
  ) {
    e.preventDefault();
    if (inFlightRef.current) return;
    setError(null);
    setFeedback(null);

    if (parsedPayKobo === null || parsedPayKobo <= 0) {
      setError(
        kind === "refund"
          ? "Please enter a valid refund amount."
          : "Please enter a valid payment amount."
      );
      return;
    }

    if (!ensureOnline()) return;

    inFlightRef.current = true;
    setBusy(true);
    try {
      const res = await addPaymentAction({
        saleId: sale.id,
        amountKobo: parsedPayKobo,
        paidOn,
        method,
        kind,
        note: paymentNote.trim() || null,
        clientRequestId: paymentRequestId,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      setAmountText("");
      setPaymentNote("");
      setPaymentRequestId(crypto.randomUUID());
      setMode("view");
      if (kind === "refund") {
        setFeedback(
          `Refund of ${formatKoboAsNaira(parsedPayKobo)} recorded.`
        );
      } else {
        setFeedback(
          res.data.balance_kobo === 0
            ? "Payment recorded. This sale is now paid in full!"
            : `Payment recorded. ${sale.customer_name} still has ${formatKoboAsNaira(
                res.data.balance_kobo
              )} to pay.`
        );
      }
      router.refresh();
    } catch {
      try {
        const recovered = await findPaymentByRequestIdAction(
          sale.id,
          paymentRequestId
        );
        if (recovered) {
          setAmountText("");
          setPaymentNote("");
          setPaymentRequestId(crypto.randomUUID());
          setMode("view");
          setFeedback(
            kind === "refund"
              ? "Refund recorded."
              : recovered.balance_kobo === 0
              ? "Payment recorded. This sale is now paid in full!"
              : `Payment recorded. ${sale.customer_name} still has ${formatKoboAsNaira(
                  recovered.balance_kobo
                )} to pay.`
          );
          router.refresh();
          return;
        }
      } catch {
        // Still unreachable
      }
      setError("Not saved yet. Try again.");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  async function handleCorrectSale(e: React.FormEvent) {
    e.preventDefault();
    if (inFlightRef.current) return;
    setError(null);
    setFeedback(null);

    const newTotalKobo = parseNairaInputToKobo(editTotalText);
    if (newTotalKobo === null || newTotalKobo <= 0) {
      setError("Please enter a valid total amount.");
      return;
    }

    if (!ensureOnline()) return;

    inFlightRef.current = true;
    setBusy(true);
    try {
      const res = await correctSaleAction({
        saleId: sale.id,
        description: editDesc,
        totalKobo: newTotalKobo,
        saleDate: editSaleDate,
        dueDate: editDueDate || null,
        note: editNote || null,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setMode("view");
      setFeedback("Sale updated and recorded in change history.");
      router.refresh();
    } catch {
      setError("Not saved yet. Try again.");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  async function handleReversePayment(paymentId: string) {
    if (inFlightRef.current) return;
    setError(null);
    setFeedback(null);
    if (!ensureOnline()) return;

    inFlightRef.current = true;
    setBusy(true);
    try {
      const res = await reversePaymentAction(paymentId, sale.id);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setFeedback("Payment marked as reversed.");
      router.refresh();
    } catch {
      setError("Not saved yet. Try again.");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  async function handleCancelSale() {
    if (inFlightRef.current) return;
    setError(null);
    setFeedback(null);

    let refundAmountKobo = 0;
    if (sale.paid_kobo > 0 && cancelRefundChoice === "refund") {
      const parsed = parseNairaInputToKobo(cancelRefundText);
      if (parsed === null || parsed <= 0) {
        setError(
          "Please enter a valid refund amount, or choose to keep the payment on record."
        );
        return;
      }
      if (parsed > sale.paid_kobo) {
        setError("Refund cannot be more than what the customer has paid.");
        return;
      }
      refundAmountKobo = parsed;
    }

    if (!ensureOnline()) return;

    inFlightRef.current = true;
    setBusy(true);
    try {
      const res = await cancelSaleAction({
        saleId: sale.id,
        refundAmountKobo,
        refundMethod: cancelRefundMethod,
        refundDate: getLagosTodayISO(),
        refundClientRequestId: cancelRefundRequestId,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setCancelRefundRequestId(crypto.randomUUID());
      setMode("view");
      setFeedback(
        refundAmountKobo > 0
          ? `Sale cancelled and refund of ${formatKoboAsNaira(
              refundAmountKobo
            )} recorded.`
          : "Sale marked as cancelled."
      );
      router.refresh();
    } catch {
      setError("Not saved yet. Try again.");
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  const isPaymentForm = mode === "add-payment" || mode === "record-refund";
  const isRefundForm = mode === "record-refund";

  return (
    <div className="space-y-5">
      {/* Main summary card */}
      <section className="rounded-2xl border border-border bg-white p-5 shadow-xs">
        <div className="flex items-start gap-3">
          <Avatar name={sale.customer_name} />
          <div className="min-w-0 flex-1">
            <Link
              href={`/customers/${sale.customer_id}`}
              className="text-xs font-semibold text-forest hover:underline"
            >
              {sale.customer_name}
            </Link>
            <h1 className="mt-0.5 font-heading text-lg font-bold leading-snug text-charcoal">
              {sale.description}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span>Sold {formatCalendarDate(sale.sale_date)}</span>
              {sale.due_date && dueInfo && (
                <DuePill tone={dueInfo.tone} label={dueInfo.label} />
              )}
            </div>
          </div>
          <StatusBadge status={sale.status} />
        </div>

        {parsedLineItems && (
          <ul className="mt-3 space-y-1 rounded-xl border border-border bg-[#fbfdfc] p-3 text-xs">
            {parsedLineItems.map((item, index) => (
              <li
                key={index}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-charcoal">
                  <span className="font-semibold text-muted">
                    {item.quantity}×
                  </span>{" "}
                  {item.name}
                </span>
                <span className="shrink-0 font-semibold text-charcoal">
                  {item.subtotalText}
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#f8fbf9] p-3.5 text-center">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
              Total
            </p>
            <p className="mt-0.5 font-heading text-sm font-bold text-charcoal">
              {formatKoboAsNaira(sale.total_kobo)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
              Net paid
            </p>
            <p className="mt-0.5 font-heading text-sm font-bold text-forest">
              {formatKoboAsNaira(sale.paid_kobo)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
              Balance
            </p>
            <p className="mt-0.5 font-heading text-sm font-bold text-charcoal">
              {sale.status_flag === "cancelled"
                ? "Cancelled"
                : sale.balance_kobo === 0
                ? "Paid"
                : formatKoboAsNaira(sale.balance_kobo)}
            </p>
          </div>
        </div>

        {sale.status_flag === "active" && (
          <div className="mt-3 flex items-center gap-2.5">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#eef3f1]">
              <div
                className={`h-full rounded-full ${
                  sale.balance_kobo === 0 ? "bg-forest" : "bg-forest/80"
                }`}
                style={{ width: `${paidPct}%` }}
              />
            </div>
            <span className="shrink-0 text-[11px] font-semibold text-muted">
              {paidPct}% paid
            </span>
          </div>
        )}

        {sale.note && (
          <p className="mt-3 rounded-xl bg-cream px-3.5 py-2.5 text-xs text-charcoal">
            Note: {sale.note}
          </p>
        )}

        {feedback && (
          <p className="mt-3 flex items-start gap-2 rounded-xl bg-mint-soft px-3.5 py-2.5 text-xs font-semibold text-forest">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{feedback}</span>
          </p>
        )}

        {error && (
          <p className="mt-3 rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
            {error}
          </p>
        )}

        {/* Primary actions */}
        {mode === "view" && (
          <div className="mt-4 space-y-2">
            {sale.status_flag === "active" && sale.balance_kobo > 0 && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setAmountText("");
                  setMode("add-payment");
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark active:scale-[0.99]"
              >
                <ArrowDownLeft className="h-4 w-4 stroke-[2.5]" />
                <span>Record payment</span>
              </button>
            )}
            {sale.status_flag === "active" && sale.balance_kobo === 0 && (
              <p className="flex items-center justify-center gap-1.5 rounded-xl bg-mint-soft px-4 py-2.5 text-xs font-semibold text-forest">
                <CheckCircle2 className="h-4 w-4" />
                This sale is paid in full.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              {sale.paid_kobo > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setAmountText(koboToNairaInputString(sale.paid_kobo));
                    setMode("record-refund");
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2.5 text-xs font-semibold text-charcoal hover:bg-cream"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Record refund</span>
                </button>
              )}
              {sale.status_flag === "active" && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode("correct");
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2.5 text-xs font-semibold text-charcoal hover:bg-mint-soft"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Correct</span>
                </button>
              )}
              {sale.status_flag === "active" && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setCancelRefundText(koboToNairaInputString(sale.paid_kobo));
                    setCancelRefundChoice(sale.paid_kobo > 0 ? "refund" : "keep");
                    setMode("cancel");
                  }}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Cancel sale</span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Record payment / refund sheet (Bumpa + Zoho Books pattern) */}
      {isPaymentForm && (
        <form
          onSubmit={(e) =>
            handleAddPaymentOrRefund(e, isRefundForm ? "refund" : "payment")
          }
          className={`space-y-4 rounded-2xl border bg-white p-5 shadow-xs ${
            isRefundForm ? "border-rose-200" : "border-forest/30"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-full ${
                  isRefundForm
                    ? "bg-rose-50 text-rose-700"
                    : "bg-mint-soft text-forest"
                }`}
              >
                {isRefundForm ? (
                  <ArrowUpRight className="h-5 w-5" />
                ) : (
                  <ArrowDownLeft className="h-5 w-5" />
                )}
              </span>
              <div>
                <h2 className="font-heading text-base font-bold text-charcoal">
                  {isRefundForm ? "Record a refund" : "Record payment"}
                </h2>
                <p className="text-xs text-muted">
                  {sale.customer_name} · {sale.description}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMode("view")}
              aria-label="Close payment form"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted hover:bg-mint-soft hover:text-charcoal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Outstanding balance strip */}
          <div
            className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-3 ${
              isRefundForm ? "bg-rose-50/70" : "bg-cream"
            }`}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                {isRefundForm ? "Paid so far" : "Outstanding balance"}
              </p>
              <p className="mt-0.5 font-heading text-xl font-bold tracking-tight text-charcoal">
                {formatKoboAsNaira(
                  isRefundForm ? sale.paid_kobo : sale.balance_kobo
                )}
              </p>
            </div>
            <p className="text-right text-[11px] leading-snug text-muted">
              of {formatKoboAsNaira(sale.total_kobo)} total
              <br />
              {sale.paid_kobo > 0 && !isRefundForm
                ? `${formatKoboAsNaira(sale.paid_kobo)} already paid`
                : `Sold ${formatCalendarDate(sale.sale_date)}`}
            </p>
          </div>

          <div>
            <label
              htmlFor="add-pay-amount"
              className="block text-sm font-semibold text-charcoal"
            >
              Amount (₦)
            </label>
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-heading text-lg font-bold text-muted">
                ₦
              </span>
              <input
                id="add-pay-amount"
                type="text"
                inputMode="decimal"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
                placeholder="e.g. 15,000 or 15k"
                className="w-full rounded-xl border border-border py-3.5 pr-3.5 pl-9 font-heading text-xl font-bold text-charcoal outline-none placeholder:font-sans placeholder:text-base placeholder:font-normal focus:border-forest"
              />
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              {isRefundForm ? (
                <button
                  type="button"
                  onClick={() =>
                    setAmountText(koboToNairaInputString(sale.paid_kobo))
                  }
                  className="rounded-full border border-border bg-[#f8fbf9] px-3 py-1.5 text-xs font-semibold text-charcoal transition hover:border-forest hover:bg-mint-soft"
                >
                  Refund full paid ({formatKoboAsNaira(sale.paid_kobo)})
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setAmountText(koboToNairaInputString(sale.balance_kobo))
                    }
                    className="rounded-full border border-border bg-[#f8fbf9] px-3 py-1.5 text-xs font-semibold text-charcoal transition hover:border-forest hover:bg-mint-soft"
                  >
                    Full balance ({formatKoboAsNaira(sale.balance_kobo)})
                  </button>
                  {sale.balance_kobo > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setAmountText(
                          koboToNairaInputString(Math.floor(sale.balance_kobo / 2))
                        )
                      }
                      className="rounded-full border border-border bg-[#f8fbf9] px-3 py-1.5 text-xs font-semibold text-charcoal transition hover:border-forest hover:bg-mint-soft"
                    >
                      Half ({formatKoboAsNaira(Math.floor(sale.balance_kobo / 2))})
                    </button>
                  )}
                </>
              )}
            </div>

            {/* Live balance preview */}
            {!isRefundForm &&
              previewNewBalance !== null &&
              parsedPayKobo !== null &&
              parsedPayKobo > 0 && (
                <div
                  className={`mt-3 rounded-xl border px-3.5 py-2.5 ${
                    previewNewBalance < 0
                      ? "border-rose-200 bg-rose-50"
                      : previewNewBalance === 0
                      ? "border-mint bg-mint-soft"
                      : "border-border bg-[#f8fbf9]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-muted">After this payment</span>
                    <span
                      className={`font-heading text-sm font-bold ${
                        previewNewBalance < 0
                          ? "text-rose-700"
                          : previewNewBalance === 0
                          ? "text-forest"
                          : "text-charcoal"
                      }`}
                    >
                      {previewNewBalance < 0
                        ? "More than owed"
                        : previewNewBalance === 0
                        ? "Paid in full"
                        : formatKoboAsNaira(previewNewBalance)}
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-[11px] ${
                      previewNewBalance < 0
                        ? "font-semibold text-rose-700"
                        : "text-muted"
                    }`}
                  >
                    {previewNewBalance < 0
                      ? "That's more than the customer owes."
                      : previewNewBalance === 0
                      ? "New balance after saving: Paid in full"
                      : `New balance after saving: ${formatKoboAsNaira(
                          previewNewBalance
                        )}`}
                  </p>
                </div>
              )}
            {isRefundForm &&
              previewRemainingPaid !== null &&
              parsedPayKobo !== null &&
              parsedPayKobo > 0 && (
                <div
                  className={`mt-3 rounded-xl border px-3.5 py-2.5 ${
                    previewRemainingPaid < 0
                      ? "border-rose-200 bg-rose-50"
                      : "border-border bg-[#f8fbf9]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-muted">Net paid after refund</span>
                    <span
                      className={`font-heading text-sm font-bold ${
                        previewRemainingPaid < 0
                          ? "text-rose-700"
                          : "text-charcoal"
                      }`}
                    >
                      {previewRemainingPaid < 0
                        ? "Too much"
                        : formatKoboAsNaira(previewRemainingPaid)}
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-[11px] ${
                      previewRemainingPaid < 0
                        ? "font-semibold text-rose-700"
                        : "text-muted"
                    }`}
                  >
                    {previewRemainingPaid < 0
                      ? "Refund cannot be more than what the customer has paid."
                      : `Net paid after refund: ${formatKoboAsNaira(
                          previewRemainingPaid
                        )}`}
                  </p>
                </div>
              )}
          </div>

          <div>
            <span className="block text-xs font-semibold text-charcoal">
              How was it paid?
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(["transfer", "cash", "other"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  aria-pressed={method === m}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition ${
                    method === m
                      ? "border-forest bg-mint-soft text-forest"
                      : "border-border bg-white text-muted hover:text-charcoal"
                  }`}
                >
                  <MethodIcon method={m} className="h-3.5 w-3.5" />
                  <span>{paymentMethodLabel(m)}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="add-pay-date"
                className="block text-xs font-semibold text-charcoal"
              >
                Date
              </label>
              <input
                id="add-pay-date"
                type="date"
                value={paidOn}
                onChange={(e) => setPaidOn(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm text-charcoal outline-none focus:border-forest"
              />
            </div>
            <div>
              <label
                htmlFor="add-pay-note"
                className="block text-xs font-semibold text-charcoal"
              >
                Note (optional)
              </label>
              <input
                id="add-pay-note"
                type="text"
                value={paymentNote}
                onChange={(e) => setPaymentNote(e.target.value)}
                placeholder={
                  isRefundForm ? "e.g. Returned shirt" : "e.g. OPay alert"
                }
                className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm text-charcoal outline-none focus:border-forest"
              />
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode("view")}
              className="rounded-xl border border-border px-4 py-3 text-xs font-semibold text-charcoal"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`flex-1 rounded-xl px-4 py-3 text-sm font-bold text-white transition disabled:opacity-60 ${
                isRefundForm
                  ? "bg-rose-700 hover:bg-rose-800"
                  : "bg-forest hover:bg-forest-dark"
              }`}
            >
              {busy
                ? "Saving..."
                : isRefundForm
                ? "Confirm refund"
                : "Confirm payment"}
            </button>
          </div>
        </form>
      )}

      {/* Correct Sale Form */}
      {mode === "correct" && (
        <form
          onSubmit={handleCorrectSale}
          className="space-y-4 rounded-2xl border border-border bg-white p-5 shadow-xs"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-heading text-base font-bold text-charcoal">
              Correct sale details
            </h2>
            <button
              type="button"
              onClick={() => setMode("view")}
              aria-label="Close correction form"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted hover:bg-mint-soft hover:text-charcoal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div>
            <label className="block text-xs font-semibold text-charcoal">
              What was sold
            </label>
            <input
              type="text"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm outline-none focus:border-forest"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-charcoal">
              Total (₦)
            </label>
            <input
              type="text"
              value={editTotalText}
              onChange={(e) => setEditTotalText(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm outline-none focus:border-forest"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-charcoal">
                Sale date
              </label>
              <input
                type="date"
                value={editSaleDate}
                onChange={(e) => setEditSaleDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm outline-none focus:border-forest"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-charcoal">
                Due date (optional)
              </label>
              <input
                type="date"
                value={editDueDate}
                onChange={(e) => setEditDueDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm outline-none focus:border-forest"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-charcoal">
              Note
            </label>
            <input
              type="text"
              value={editNote}
              onChange={(e) => setEditNote(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm outline-none focus:border-forest"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode("view")}
              className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="flex-1 rounded-xl bg-forest px-4 py-2.5 text-sm font-bold text-white"
            >
              {busy ? "Saving..." : "Save correction"}
            </button>
          </div>
        </form>
      )}

      {/* Cancel confirmation (T4: refund or keep payment on record) */}
      {mode === "cancel" && (
        <div className="space-y-4 rounded-2xl border border-rose-200 bg-rose-50/70 p-5">
          <div>
            <h2 className="font-heading text-base font-bold text-rose-900">
              Cancel this sale?
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-rose-800">
              {sale.paid_kobo > 0
                ? `The customer has paid ${formatKoboAsNaira(
                    sale.paid_kobo
                  )}. Choose whether to record a refund now or leave the payment on record.`
                : "This sale will stay in history as cancelled and drop off your Owing list."}
            </p>
          </div>

          {sale.paid_kobo > 0 && (
            <div className="space-y-3 rounded-xl border border-rose-200 bg-white p-3.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCancelRefundChoice("refund")}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                    cancelRefundChoice === "refund"
                      ? "border-forest bg-mint-soft text-forest"
                      : "border-border text-muted"
                  }`}
                >
                  Record a refund
                </button>
                <button
                  type="button"
                  onClick={() => setCancelRefundChoice("keep")}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                    cancelRefundChoice === "keep"
                      ? "border-charcoal bg-cream text-charcoal"
                      : "border-border text-muted"
                  }`}
                >
                  Keep on record
                </button>
              </div>

              {cancelRefundChoice === "refund" ? (
                <div className="space-y-2.5">
                  <div>
                    <label
                      htmlFor="cancel-refund-amount"
                      className="block text-xs font-semibold text-charcoal"
                    >
                      Refund amount (₦)
                    </label>
                    <input
                      id="cancel-refund-amount"
                      type="text"
                      inputMode="decimal"
                      value={cancelRefundText}
                      onChange={(e) => setCancelRefundText(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm text-charcoal outline-none focus:border-forest"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(["transfer", "cash", "other"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setCancelRefundMethod(m)}
                        className={`rounded-xl border py-2 text-xs font-semibold capitalize ${
                          cancelRefundMethod === m
                            ? "border-forest bg-mint-soft text-forest"
                            : "border-border text-muted"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted">
                  Existing payments ({formatKoboAsNaira(sale.paid_kobo)}) stay in
                  history, and you can still record a refund later if needed.
                </p>
              )}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMode("view")}
              className="rounded-xl border border-border bg-white px-4 py-2.5 text-xs font-semibold text-charcoal"
            >
              Keep sale
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleCancelSale}
              className="flex-1 rounded-xl bg-rose-700 px-4 py-2.5 text-xs font-bold text-white"
            >
              {busy
                ? "Cancelling..."
                : sale.paid_kobo > 0 && cancelRefundChoice === "refund"
                ? "Cancel & record refund"
                : "Yes, cancel sale"}
            </button>
          </div>
        </div>
      )}

      {/* Payments list */}
      <section className="space-y-2.5 rounded-2xl border border-border bg-white p-5">
        <h2 className="font-heading text-base font-bold text-charcoal">
          Payments &amp; refunds ({sale.payments.length})
        </h2>
        {sale.payments.length === 0 ? (
          <p className="text-xs text-muted">No payments recorded yet.</p>
        ) : (
          <div className="divide-y divide-border">
            {sale.payments.map((p) => {
              const isRefund = p.kind === "refund";
              return (
                <div
                  key={p.id}
                  className="flex items-center gap-3 py-3 first:pt-1 last:pb-1"
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                      p.reversed
                        ? "bg-slate-100 text-slate-500"
                        : isRefund
                        ? "bg-rose-50 text-rose-700"
                        : "bg-mint-soft text-forest"
                    }`}
                  >
                    {isRefund ? (
                      <ArrowUpRight className="h-4 w-4" />
                    ) : (
                      <MethodIcon method={p.method} className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-semibold ${
                        p.reversed
                          ? "text-muted line-through"
                          : isRefund
                          ? "text-rose-700"
                          : "text-charcoal"
                      }`}
                    >
                      {isRefund ? "-" : ""}
                      {formatKoboAsNaira(p.amount_kobo)}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {formatCalendarDate(p.paid_on)} ·{" "}
                      {paymentMethodLabel(p.method)}
                      {p.note ? ` · ${p.note}` : ""}
                      {p.reversed ? " · Reversed" : ""}
                    </p>
                  </div>
                  {!p.reversed && sale.status_flag === "active" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleReversePayment(p.id)}
                      className="shrink-0 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-muted hover:bg-rose-50 hover:text-rose-800"
                    >
                      Reverse
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Change history */}
      {sale.history.length > 0 && (
        <section className="space-y-2.5 rounded-2xl border border-border bg-white p-5">
          <h2 className="font-heading text-base font-bold text-charcoal">
            Change history
          </h2>
          <div className="space-y-2.5">
            {sale.history.map((item) => (
              <div
                key={item.id}
                className="rounded-xl bg-[#f8fbf9] p-3 text-xs"
              >
                <p className="font-semibold text-charcoal">{item.summary}</p>
                {item.before_text && (
                  <p className="mt-1 text-muted">Before: {item.before_text}</p>
                )}
                {item.after_text && (
                  <p className="text-forest">After: {item.after_text}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
