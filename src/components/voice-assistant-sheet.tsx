"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Mic,
  Send,
  ShieldCheck,
  Square,
  Sparkles,
  X,
} from "lucide-react";
import {
  addPaymentAction,
  createSaleAction,
  getAssistantContextAction,
} from "@/app/actions";
import { paymentMethodLabel } from "@/lib/activity";
import {
  applyVoiceFollowUpAnswer,
  buildVoiceFollowUp,
  completeSaleDraft,
  type VoiceDraft,
} from "@/lib/ai/voice-draft";
import type { AssistantSettings } from "@/lib/assistant-settings";
import { formatCalendarDate, getLagosTodayISO } from "@/lib/dates";
import { formatKoboAsNaira, koboToNairaInputString, parseNairaInputToKobo } from "@/lib/money";
import { useSpeechRecognition } from "@/lib/use-speech-recognition";
import type { PaymentMethod, SaleWithSummary } from "@/lib/types";

type AssistantContext = Awaited<ReturnType<typeof getAssistantContextAction>>;
type CandidateOrder = AssistantContext["openSales"][number];

type Phase = "ready" | "interpreting" | "clarifying" | "review" | "saved";

const METHODS: PaymentMethod[] = ["transfer", "cash", "other"];

function newRequestId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `voice-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function VoiceAssistantSheet({
  open,
  onClose,
  settings,
  onEnableVoice,
}: {
  open: boolean;
  onClose: () => void;
  settings: AssistantSettings;
  onEnableVoice: () => void;
}) {
  const router = useRouter();
  const speech = useSpeechRecognition();
  const [phase, setPhase] = useState<Phase>("ready");
  const [messages, setMessages] = useState<
    Array<{ from: "assistant" | "user"; text: string }>
  >([]);
  const [draft, setDraft] = useState<VoiceDraft | null>(null);
  const [followUp, setFollowUp] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typedNote, setTypedNote] = useState("");
  const [answer, setAnswer] = useState("");
  const [candidateOrders, setCandidateOrders] = useState<CandidateOrder[]>([]);
  const [selectedSaleId, setSelectedSaleId] = useState<string>("");
  const [savedSummary, setSavedSummary] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [duplicatePrompt, setDuplicatePrompt] = useState(false);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);

  // Editable review fields (authoritative calculations happen below).
  const [customerName, setCustomerName] = useState("");
  const [itemDescription, setItemDescription] = useState("");
  const [quantity, setQuantity] = useState("");
  const [totalNaira, setTotalNaira] = useState("");
  const [paidNaira, setPaidNaira] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [saleDate, setSaleDate] = useState(getLagosTodayISO());

  const pendingRequestRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, phase]);

  const reset = useCallback(() => {
    speech.cancel();
    setPhase("ready");
    setMessages([]);
    setDraft(null);
    setFollowUp(null);
    setWarning(null);
    setError(null);
    setTypedNote("");
    setAnswer("");
    setCandidateOrders([]);
    setSelectedSaleId("");
    setSavedSummary(null);
    setSaving(false);
    setDuplicatePrompt(false);
    setConfirmDuplicate(false);
    setCustomerName("");
    setItemDescription("");
    setQuantity("");
    setTotalNaira("");
    setPaidNaira("");
    setMethod("transfer");
    setSaleDate(getLagosTodayISO());
    pendingRequestRef.current = null;
  }, [speech.cancel]);

  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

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

  const populateReview = useCallback(
    (next: VoiceDraft, orders: CandidateOrder[]) => {
      setDraft(next);
      setCustomerName(next.customerName ?? "");
      setItemDescription(next.itemDescription ?? "");
      setQuantity(next.quantity ? String(next.quantity) : "");
      setTotalNaira(
        next.totalKobo !== null ? koboToNairaInputString(next.totalKobo) : ""
      );
      setPaidNaira(
        next.amountPaidKobo !== null
          ? koboToNairaInputString(next.amountPaidKobo)
          : ""
      );
      setMethod(next.paymentMethod ?? "transfer");
      setSaleDate(next.saleDate || getLagosTodayISO());
      setCandidateOrders(orders);
      setSelectedSaleId(orders.length === 1 ? orders[0]!.id : "");
      setPhase("review");
    },
    []
  );

  const interpret = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) {
        setError("Speak or type what happened, then tap Understand.");
        return;
      }
      const requestId = newRequestId();
      pendingRequestRef.current = requestId;
      setError(null);
      setWarning(null);
      setPhase("interpreting");
      setMessages((prev) => [...prev, { from: "user", text: trimmed }]);
      setTypedNote("");

      try {
        const response = await fetch("/api/ai/interpret-voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript: trimmed }),
        });
        const data = (await response.json()) as {
          draft?: VoiceDraft;
          followUp?: string | null;
          candidateOrders?: CandidateOrder[];
          warning?: string | null;
          error?: string;
        };
        if (pendingRequestRef.current !== requestId) return;
        if (!response.ok || !data.draft) {
          throw new Error(data.error ?? "I couldn't understand that. Please try again.");
        }
        setWarning(data.warning ?? null);
        const nextFollowUp = data.followUp ?? null;
        setFollowUp(nextFollowUp);
        setCandidateOrders(data.candidateOrders ?? []);
        setDraft(data.draft);

        if (nextFollowUp) {
          setPhase("clarifying");
          setMessages((prev) => [
            ...prev,
            { from: "assistant", text: nextFollowUp },
          ]);
        } else {
          populateReview(data.draft, data.candidateOrders ?? []);
        }
      } catch (err) {
        if (pendingRequestRef.current !== requestId) return;
        setPhase("ready");
        setError(
          err instanceof Error ? err.message : "Could not reach REKORA. Please try again."
        );
      }
    },
    [populateReview]
  );

  const handleStartListening = () => {
    setError(null);
    setPhase("ready");
    speech.start();
  };

  const handleStopAndInterpret = () => {
    speech.stop();
    const text = [speech.transcript, speech.interimTranscript]
      .join(" ")
      .trim();
    if (!text) {
      setError("I didn't catch that. Please speak again or type your note.");
      return;
    }
    void interpret(text);
  };

  const handleFollowUpSubmit = (rawText?: string) => {
    const text = (rawText ?? answer).trim();
    if (!text || !draft) return;
    setAnswer("");
    setMessages((prev) => [...prev, { from: "user", text }]);
    const updated = applyVoiceFollowUpAnswer(draft, text);
    const nextFollowUp = buildVoiceFollowUp(updated, candidateOrders);
    setDraft(updated);
    setFollowUp(nextFollowUp);

    if (nextFollowUp) {
      setMessages((prev) => [
        ...prev,
        { from: "assistant", text: nextFollowUp },
      ]);
    } else {
      populateReview(updated, candidateOrders);
    }
  };

  const parsedTotalKobo =
    totalNaira.trim() === "" ? null : parseNairaInputToKobo(totalNaira);
  const parsedPaidKobo =
    paidNaira.trim() === "" ? 0 : parseNairaInputToKobo(paidNaira);
  const parsedQuantity =
    quantity.trim() === "" ? null : Number(quantity.trim());
  const balanceKobo =
    parsedTotalKobo !== null && parsedPaidKobo !== null
      ? parsedTotalKobo - parsedPaidKobo
      : null;

  const reviewBlockingError = useMemo(() => {
    if (!draft) return null;
    if (draft.intent === "payment_received") {
      if (parsedPaidKobo === null || parsedPaidKobo <= 0) {
        return "Enter the amount received.";
      }
      if (!selectedSaleId) {
        return "Choose which open order this payment belongs to. We never guess.";
      }
      return null;
    }
    if (!itemDescription.trim()) return "Enter what was sold.";
    if (parsedTotalKobo === null || parsedTotalKobo <= 0) {
      return "Enter a valid total sale amount.";
    }
    if (parsedPaidKobo === null || parsedPaidKobo < 0) {
      return "Enter a valid amount paid (0 if nothing yet).";
    }
    if (parsedPaidKobo > parsedTotalKobo) {
      return "That's more than the customer owes. Please check the amount.";
    }
    return null;
  }, [draft, itemDescription, parsedPaidKobo, parsedTotalKobo, selectedSaleId]);

  const handleConfirmSave = async () => {
    if (!draft || reviewBlockingError || saving) return;
    setSaving(true);
    setError(null);
    const clientRequestId = newRequestId();

    try {
      if (draft.intent === "payment_received") {
        const result = await addPaymentAction({
          saleId: selectedSaleId,
          amountKobo: parsedPaidKobo!,
          paidOn: saleDate,
          method,
          note: draft.notes.length ? draft.notes.join("; ") : null,
          clientRequestId,
        });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setSavedSummary(
          `Recorded ${formatKoboAsNaira(parsedPaidKobo!)} received from ${
            customerName.trim() || "customer"
          }. Remaining on this order: ${formatKoboAsNaira(
            result.data.balance_kobo
          )}.`
        );
      } else {
        const description =
          parsedQuantity && parsedQuantity > 1
            ? `${parsedQuantity} ${itemDescription.trim().replace(/^\d+\s+/, "")}`
            : itemDescription.trim();
        const result = await createSaleAction({
          customerName: customerName.trim() || "Walk-in customer",
          description,
          totalKobo: parsedTotalKobo!,
          saleDate,
          dueDate: null,
          note: draft.notes.length ? draft.notes.join("; ") : null,
          firstPaymentKobo: parsedPaidKobo ?? 0,
          firstPaymentMethod: method,
          clientRequestId,
          confirmDuplicate,
        });
        if (!result.ok) {
          if (result.code === "DUPLICATE_WARNING") {
            setDuplicatePrompt(true);
          } else {
            setError(result.error);
          }
          return;
        }
        setSavedSummary(
          `${result.data.customer_name}: ${formatKoboAsNaira(
            result.data.total_kobo
          )} sale, ${formatKoboAsNaira(result.data.paid_kobo)} paid, ${formatKoboAsNaira(
            result.data.balance_kobo
          )} left to pay.`
        );
      }

      setPhase("saved");
      router.refresh();
    } catch {
      try {
        const recovered = await import("@/app/actions").then((m) =>
          m.findSaleByRequestIdAction(clientRequestId)
        );
        if (recovered) {
          setSavedSummary("Your transaction was saved.");
          setPhase("saved");
          router.refresh();
          return;
        }
      } catch {
        // Still unreachable; keep the confirmation card so nothing is lost.
      }
      setError("Not saved yet. Check your connection and tap Confirm & save again.");
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const voiceLabel =
    speech.status === "listening"
      ? "Listening... tap to stop"
      : "Tap to speak";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Voice assistant"
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
    >
      <button
        type="button"
        aria-label="Close voice assistant"
        onClick={onClose}
        className="absolute inset-0 h-full w-full bg-charcoal/40 backdrop-blur-[2px]"
      />

      <div className="relative z-10 flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[90vh] sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-mint-soft text-forest">
              <Sparkles className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="font-heading text-base font-bold text-charcoal">
                REKORA voice assistant
              </h2>
              <p className="mt-0.5 text-[11px] text-muted">
                Speak naturally. You confirm before anything is saved.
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
          {warning && (
            <p className="mb-3 rounded-xl bg-cream px-3 py-2 text-xs text-charcoal">
              {warning}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
            >
              {error}
            </p>
          )}

          {!settings.voiceEnabled ? (
            <div className="space-y-4 py-3">
              <div className="rounded-2xl border border-border bg-[#f8fbf9] p-4">
                <div className="flex items-center gap-2 text-forest">
                  <ShieldCheck className="h-5 w-5" />
                  <h3 className="font-heading text-sm font-bold text-charcoal">
                    Enable your voice assistant
                  </h3>
                </div>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted">
                  <li>
                    Your browser asks for <strong className="text-charcoal">microphone permission</strong> only when you tap the mic. REKORA never listens in the background.
                  </li>
                  <li>
                    Your spoken note is transcribed and interpreted to prepare an editable draft. <strong className="text-charcoal">Nothing is saved until you confirm it.</strong>
                  </li>
                  <li>
                    You can turn voice off anytime in Help.
                  </li>
                </ul>
              </div>
              <button
                type="button"
                onClick={onEnableVoice}
                className="w-full rounded-xl bg-forest px-4 py-3.5 text-sm font-bold text-white transition hover:bg-forest-dark"
              >
                Turn on voice assistant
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
                  Saved! Your records are up to date.
                </h3>
                <p className="mt-1.5 text-sm text-muted">{savedSummary}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  reset();
                }}
                className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark"
              >
                Record another by voice
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal"
              >
                Done
              </button>
            </div>
          ) : phase === "review" || phase === "clarifying" ? (
            <div className="space-y-4">
              <div
                ref={scrollRef}
                className="max-h-40 space-y-2 overflow-y-auto rounded-xl bg-[#f8fbf9] p-3"
              >
                {messages.map((msg, i) => (
                  <p
                    key={i}
                    className={`text-xs leading-relaxed ${
                      msg.from === "assistant"
                        ? "font-medium text-forest"
                        : "text-charcoal"
                    }`}
                  >
                    {msg.from === "assistant" ? "REKORA: " : "You: "}
                    {msg.text}
                  </p>
                ))}
              </div>

              {phase === "clarifying" && (
                <div className="space-y-3 rounded-2xl border border-forest/25 bg-mint-soft/50 p-4">
                  <p className="text-sm font-semibold text-charcoal">
                    {followUp}
                  </p>

                  {draft?.intent === "payment_received" &&
                    followUp?.includes("Which order") &&
                    candidateOrders.length > 1 && (
                      <div className="space-y-2">
                        {candidateOrders.map((order) => (
                          <button
                            key={order.id}
                            type="button"
                            onClick={() => {
                              setSelectedSaleId(order.id);
                              const updated: VoiceDraft = {
                                ...draft,
                                linkedSaleId: order.id,
                                paymentMethod: draft.paymentMethod ?? "transfer",
                              };
                              populateReview(updated, candidateOrders);
                            }}
                            className="flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-white px-3 py-2.5 text-left text-xs hover:border-forest"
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

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={answer}
                      onChange={(e) => setAnswer(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleFollowUpSubmit();
                        }
                      }}
                      placeholder="Type your answer..."
                      className="min-w-0 flex-1 rounded-xl border border-border bg-white px-3.5 py-2.5 text-sm text-charcoal outline-none focus:border-forest"
                    />
                    <button
                      type="button"
                      onClick={() => handleFollowUpSubmit()}
                      className="inline-flex items-center gap-1 rounded-xl bg-forest px-3.5 py-2.5 text-xs font-bold text-white"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Send
                    </button>
                  </div>
                  <p className="text-[11px] text-muted">
                    You can also answer with your microphone from the Ready screen.
                  </p>
                </div>
              )}

              {phase === "review" && draft && (
                <div className="space-y-4 rounded-2xl border border-border bg-white p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-forest">
                        {draft.intent === "payment_received"
                          ? "Payment received"
                          : "Sale to confirm"}
                      </p>
                      <h3 className="mt-0.5 font-heading text-lg font-bold text-charcoal">
                        Check the details before saving
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPhase("clarifying");
                        setFollowUp("What would you like to change?");
                      }}
                      className="text-xs font-semibold text-forest hover:underline"
                    >
                      Edit details
                    </button>
                  </div>

                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-charcoal">
                      Customer
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Walk-in customer"
                        className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                      />
                    </label>

                    {draft.intent === "sale" ? (
                      <>
                        <div className="grid grid-cols-3 gap-2">
                          <label className="col-span-2 block text-xs font-semibold text-charcoal">
                            Item / description
                            <input
                              type="text"
                              value={itemDescription}
                              onChange={(e) => setItemDescription(e.target.value)}
                              placeholder="What was sold?"
                              className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                            />
                          </label>
                          <label className="block text-xs font-semibold text-charcoal">
                            Qty
                            <input
                              type="number"
                              min={1}
                              max={999}
                              value={quantity}
                              onChange={(e) => setQuantity(e.target.value)}
                              className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                            />
                          </label>
                        </div>
                        <label className="block text-xs font-semibold text-charcoal">
                          Total sale (₦)
                          <input
                            type="text"
                            inputMode="numeric"
                            value={totalNaira}
                            onChange={(e) => setTotalNaira(e.target.value)}
                            placeholder="0"
                            className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                          />
                        </label>
                      </>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-charcoal">
                          Apply payment to an open order
                        </p>
                        {candidateOrders.length === 0 ? (
                          <p className="rounded-xl bg-cream px-3 py-2.5 text-xs text-charcoal">
                            No open order found for this customer. Record the order first, then apply the payment.
                          </p>
                        ) : (
                          candidateOrders.map((order) => (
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
                          ))
                        )}
                      </div>
                    )}

                    <label className="block text-xs font-semibold text-charcoal">
                      {draft.intent === "payment_received"
                        ? "Amount received (₦)"
                        : "Amount paid now (₦)"}
                      <input
                        type="text"
                        inputMode="numeric"
                        value={paidNaira}
                        onChange={(e) => setPaidNaira(e.target.value)}
                        placeholder="0"
                        className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-xs font-semibold text-charcoal">
                        Payment method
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
                      <label className="block text-xs font-semibold text-charcoal">
                        Date
                        <input
                          type="date"
                          value={saleDate}
                          onChange={(e) => setSaleDate(e.target.value)}
                          className="mt-1 w-full rounded-xl border border-border px-3 py-2.5 text-sm font-normal outline-none focus:border-forest"
                        />
                      </label>
                    </div>
                  </div>

                  {draft.intent === "sale" && balanceKobo !== null && (
                    <div className="flex justify-between rounded-xl bg-[#f8fbf9] px-4 py-3 text-sm">
                      <span className="font-semibold text-charcoal">
                        Outstanding balance
                      </span>
                      <span
                        className={`font-heading font-bold ${
                          balanceKobo > 0 ? "text-amber-700" : "text-forest"
                        }`}
                      >
                        {balanceKobo < 0
                          ? "Check amount paid"
                          : balanceKobo === 0
                          ? "Paid in full"
                          : formatKoboAsNaira(balanceKobo)}
                      </span>
                    </div>
                  )}

                  {reviewBlockingError && (
                    <p className="rounded-xl bg-cream px-3 py-2 text-xs font-medium text-charcoal">
                      {reviewBlockingError}
                    </p>
                  )}

                  {duplicatePrompt && (
                    <div className="space-y-2.5 rounded-xl border border-amber-200 bg-cream p-3.5">
                      <p className="text-xs font-semibold text-charcoal">
                        This looks like a sale you already recorded. Save anyway?
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setDuplicatePrompt(false)}
                          className="rounded-xl border border-border bg-white px-3 py-2 text-xs font-semibold text-charcoal"
                        >
                          Go back
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => {
                            setDuplicatePrompt(false);
                            setConfirmDuplicate(true);
                            void handleConfirmSave();
                          }}
                          className="rounded-xl bg-forest px-3 py-2 text-xs font-bold text-white"
                        >
                          Yes, save anyway
                        </button>
                      </div>
                    </div>
                  )}

                  {!duplicatePrompt && (
                    <button
                      type="button"
                      disabled={saving || Boolean(reviewBlockingError)}
                      onClick={() => void handleConfirmSave()}
                      className="w-full rounded-xl bg-forest px-4 py-3.5 text-sm font-bold text-white transition hover:bg-forest-dark disabled:opacity-50"
                    >
                      {saving ? "Saving..." : "Confirm & save"}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : phase === "interpreting" ? (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <span className="flex h-14 w-14 animate-pulse items-center justify-center rounded-full bg-mint-soft text-forest">
                <Sparkles className="h-7 w-7" />
              </span>
              <p className="font-heading text-base font-bold text-charcoal">
                Working out the details...
              </p>
              <p className="text-xs text-muted">
                Checking amounts and matching your existing orders.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                ref={scrollRef}
                className="max-h-36 space-y-2 overflow-y-auto rounded-xl bg-[#f8fbf9] p-3"
              >
                {messages.length === 0 ? (
                  <p className="text-xs leading-relaxed text-muted">
                    Try: &ldquo;I sold three shirts for forty-five thousand naira.
                    The customer paid thirty thousand by transfer and owes me
                    fifteen thousand.&rdquo;
                  </p>
                ) : (
                  messages.map((msg, i) => (
                    <p
                      key={i}
                      className={`text-xs leading-relaxed ${
                        msg.from === "assistant"
                          ? "font-medium text-forest"
                          : "text-charcoal"
                      }`}
                    >
                      {msg.from === "assistant" ? "REKORA: " : "You: "}
                      {msg.text}
                    </p>
                  ))
                )}
              </div>

              <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-[#f8fbf9] px-4 py-6">
                <div className="relative flex h-24 w-24 items-center justify-center">
                  {speech.status === "listening" && (
                    <span className="absolute inset-0 animate-ping rounded-full bg-forest/15" />
                  )}
                  <button
                    type="button"
                    onClick={
                      speech.status === "listening"
                        ? handleStopAndInterpret
                        : handleStartListening
                    }
                    aria-label={voiceLabel}
                    className={`relative flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lg transition active:scale-95 ${
                      speech.status === "listening"
                        ? "bg-rose-500"
                        : "bg-forest hover:bg-forest-dark"
                    }`}
                  >
                    {speech.status === "listening" ? (
                      <Square className="h-7 w-7 fill-current" />
                    ) : (
                      <Mic className="h-8 w-8" />
                    )}
                  </button>
                </div>
                <p className="text-sm font-bold text-charcoal">
                  {speech.status === "listening"
                    ? "Listening... tap when you're done"
                    : speech.status === "error"
                    ? "Microphone needs attention"
                    : "Tap the mic and speak naturally"}
                </p>
                {!speech.supported && (
                  <p className="text-center text-[11px] leading-relaxed text-muted">
                    Live speech isn&apos;t available in this browser. Type what
                    you said below — we&apos;ll interpret it the same way.
                  </p>
                )}
                {(speech.transcript || speech.interimTranscript) && (
                  <p className="w-full rounded-xl bg-white px-3 py-2.5 text-center text-xs italic text-charcoal">
                    {speech.transcript} {speech.interimTranscript}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="voice-typed-note"
                  className="text-xs font-semibold text-charcoal"
                >
                  Or type / paste what you said
                </label>
                <div className="flex gap-2">
                  <input
                    id="voice-typed-note"
                    type="text"
                    value={typedNote}
                    onChange={(e) => setTypedNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void interpret(typedNote);
                      }
                    }}
                    placeholder="I sold 3 shirts for 45k..."
                    className="min-w-0 flex-1 rounded-xl border border-border px-3.5 py-3 text-sm text-charcoal outline-none focus:border-forest"
                  />
                  <button
                    type="button"
                    onClick={() => void interpret(typedNote)}
                    disabled={!typedNote.trim()}
                    className="inline-flex items-center gap-1 rounded-xl bg-forest px-4 py-3 text-xs font-bold text-white disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4" />
                    Understand
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    onClose();
                  }}
                  className="font-semibold text-muted hover:text-charcoal"
                >
                  Cancel
                </button>
                <p className="text-[11px] text-muted">
                  Nothing is saved without your confirmation.
                </p>
              </div>
            </div>
          )}
        </div>

        {phase !== "saved" && (
          <div className="flex shrink-0 items-center justify-between border-t border-border bg-[#f8fbf9] px-5 py-2.5 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft className="h-3.5 w-3.5" />
              {phase === "ready"
                ? "Ready to listen"
                : phase === "interpreting"
                ? "Processing"
                : phase === "clarifying"
                ? "Needs clarification"
                : "Ready for confirmation"}
            </span>
            <span>Private to your business</span>
          </div>
        )}
      </div>
    </div>
  );
}
