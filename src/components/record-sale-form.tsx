"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Plus, Trash2 } from "lucide-react";
import {
  createSaleAction,
  findSaleByRequestIdAction,
  searchCustomersAction,
} from "@/app/actions";
import { getLagosTodayISO } from "@/lib/dates";
import { evaluateLineItems, type SaleLineItemInput } from "@/lib/line-items";
import { formatKoboAsNaira, parseNairaInputToKobo } from "@/lib/money";
import type {
  CustomerWithSummary,
  PaymentMethod,
  SaleWithSummary,
} from "@/lib/types";

interface RecordSaleFormProps {
  initialCustomers: CustomerWithSummary[];
  itemSuggestions: Array<{ description: string; total_kobo: number }>;
  preselectedCustomer?: CustomerWithSummary | null;
  /** Used when the form is shown inside the quick-entry sheet. */
  autoFocusFirstField?: boolean;
  onSaved?: (sale: SaleWithSummary) => void;
  onClose?: () => void;
}

function toggleClass(active: boolean): string {
  return `rounded-md px-2.5 py-1 ${
    active ? "bg-white text-charcoal shadow-xs" : "text-muted"
  }`;
}

function paymentMethodClass(active: boolean): string {
  return `rounded-xl border py-2.5 text-xs font-semibold capitalize transition ${
    active
      ? "border-forest bg-mint-soft text-forest"
      : "border-border bg-white text-muted hover:text-charcoal"
  }`;
}

export function RecordSaleForm({
  initialCustomers,
  itemSuggestions,
  preselectedCustomer = null,
  autoFocusFirstField = false,
  onSaved,
  onClose,
}: RecordSaleFormProps) {
  const router = useRouter();
  const [clientRequestId, setClientRequestId] = useState<string>(() =>
    crypto.randomUUID()
  );

  const [customerQuery, setCustomerQuery] = useState(
    preselectedCustomer?.name ?? ""
  );
  const [selectedCustomer, setSelectedCustomer] =
    useState<CustomerWithSummary | null>(preselectedCustomer);
  const [customerPhone, setCustomerPhone] = useState(
    preselectedCustomer?.phone ?? ""
  );
  const [suggestions, setSuggestions] =
    useState<CustomerWithSummary[]>(initialCustomers);

  const [entryMode, setEntryMode] = useState<"simple" | "items">("simple");
  const [description, setDescription] = useState("");
  const [totalText, setTotalText] = useState("");
  const [lineItems, setLineItems] = useState<SaleLineItemInput[]>([
    { name: "", quantity: 1, unitPriceRaw: "" },
  ]);
  const [paidText, setPaidText] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [saleDate, setSaleDate] = useState(() => getLagosTodayISO());
  const [dueDate, setDueDate] = useState("");
  const [note, setNote] = useState("");

  const [step, setStep] = useState<"edit" | "review" | "saved">("edit");
  const [saving, setSaving] = useState(false);
  const inFlightRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicatePrompt, setDuplicatePrompt] = useState(false);
  const [savedSale, setSavedSale] = useState<SaleWithSummary | null>(null);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      if (selectedCustomer && customerQuery === selectedCustomer.name) {
        return;
      }
      const matches = await searchCustomersAction(customerQuery);
      if (active) {
        setSuggestions(matches);
      }
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [customerQuery, selectedCustomer]);

  const parsedSimpleTotalKobo = parseNairaInputToKobo(totalText);
  const lineItemsEval = entryMode === "items" ? evaluateLineItems(lineItems) : null;
  const parsedTotalKobo =
    entryMode === "items"
      ? lineItemsEval && lineItemsEval.ok
        ? lineItemsEval.totalKobo
        : null
      : parsedSimpleTotalKobo;
  const lineItemsError =
    entryMode === "items" && lineItemsEval && !lineItemsEval.ok
      ? lineItemsEval.error
      : null;
  const parsedPaidKobo =
    paidText.trim() === "" ? 0 : parseNairaInputToKobo(paidText);
  const previewBalanceKobo =
    parsedTotalKobo !== null && parsedPaidKobo !== null
      ? parsedTotalKobo - parsedPaidKobo
      : null;
  const resolvedDescription =
    entryMode === "items" && lineItemsEval && lineItemsEval.ok
      ? lineItemsEval.description
      : description.trim();

  function handleSelectCustomer(customer: CustomerWithSummary) {
    setSelectedCustomer(customer);
    setCustomerQuery(customer.name);
    setCustomerPhone(customer.phone ?? "");
    setError(null);
  }

  function handleReview(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (entryMode === "items") {
      if (!lineItemsEval || !lineItemsEval.ok) {
        setError(lineItemsError ?? "Please check the items you entered.");
        return;
      }
    } else if (!description.trim()) {
      setError("Please enter what was sold.");
      return;
    }
    if (parsedTotalKobo === null || parsedTotalKobo <= 0) {
      setError("Please enter a valid total amount (e.g. 45000 or 45k).");
      return;
    }
    if (parsedPaidKobo === null || parsedPaidKobo < 0) {
      setError("Please enter a valid amount paid (or leave blank for ₦0).");
      return;
    }
    if (parsedPaidKobo > parsedTotalKobo) {
      setError("That's more than the total. Please check the amount paid.");
      return;
    }
    if (dueDate && dueDate < saleDate) {
      setError("Due date cannot be before the sale date.");
      return;
    }

    setDuplicatePrompt(false);
    setStep("review");
  }

  async function handleConfirmSave(confirmDuplicate = false) {
    if (inFlightRef.current) return;
    if (parsedTotalKobo === null || parsedPaidKobo === null) return;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setError(
        "Not saved yet. You are offline — connect to mobile data or Wi-Fi and try again."
      );
      return;
    }

    inFlightRef.current = true;
    setSaving(true);
    setError(null);

    try {
      const result = await createSaleAction({
        customerId: selectedCustomer?.id,
        customerName: selectedCustomer
          ? undefined
          : customerQuery.trim() || "Walk-in customer",
        customerPhone: selectedCustomer
          ? undefined
          : customerPhone.trim() || undefined,
        description: resolvedDescription,
        totalKobo: parsedTotalKobo,
        saleDate,
        dueDate:
          previewBalanceKobo && previewBalanceKobo > 0 ? dueDate || null : null,
        note: note.trim() || null,
        firstPaymentKobo: parsedPaidKobo,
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

      setSavedSale(result.data);
      setStep("saved");
      onSaved?.(result.data);
    } catch {
      try {
        const recovered = await findSaleByRequestIdAction(clientRequestId);
        if (recovered) {
          setSavedSale(recovered);
          setStep("saved");
          onSaved?.(recovered);
          return;
        }
      } catch {
        // Still unreachable; keep form values and show clear failure state.
      }
      setError("Not saved yet. Try again.");
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  }

  function handleRecordAnother() {
    setClientRequestId(crypto.randomUUID());
    setSelectedCustomer(null);
    setCustomerQuery("");
    setCustomerPhone("");
    setEntryMode("simple");
    setDescription("");
    setTotalText("");
    setLineItems([{ name: "", quantity: 1, unitPriceRaw: "" }]);
    setPaidText("");
    setDueDate("");
    setNote("");
    setError(null);
    setDuplicatePrompt(false);
    setSavedSale(null);
    setStep("edit");
  }

  function updateLineItem(
    index: number,
    patch: Partial<SaleLineItemInput>
  ) {
    setLineItems((previous) =>
      previous.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item
      )
    );
  }

  if (step === "saved" && savedSale) {
    return (
      <div className="space-y-4 rounded-2xl border border-mint bg-white p-6 text-center shadow-xs">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-mint-soft text-forest">
          <CheckCircle2 className="h-7 w-7" />
        </div>

        <h2 className="font-heading text-xl font-bold text-charcoal">
          Got it! Your sale has been recorded.
        </h2>

        <p className="text-sm text-muted">
          {savedSale.balance_kobo > 0
            ? `${savedSale.customer_name} still has ${formatKoboAsNaira(
                savedSale.balance_kobo
              )} to pay.`
            : `${savedSale.customer_name} has paid in full.`}
        </p>

        <div className="rounded-xl bg-[#f8fbf9] p-4 text-left text-sm">
          <div className="flex justify-between gap-3 py-1">
            <span className="text-muted">Item</span>
            <span className="text-right font-semibold text-charcoal">
              {savedSale.description}
            </span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-muted">Total</span>
            <span className="font-semibold text-charcoal">
              {formatKoboAsNaira(savedSale.total_kobo)}
            </span>
          </div>
          <div className="flex justify-between py-1">
            <span className="text-muted">Paid so far</span>
            <span className="font-semibold text-forest">
              {formatKoboAsNaira(savedSale.paid_kobo)}
            </span>
          </div>
          <div className="mt-1 flex justify-between border-t border-border pt-2">
            <span className="font-semibold text-charcoal">Balance</span>
            <span className="font-heading font-bold text-charcoal">
              {savedSale.balance_kobo === 0
                ? "Paid"
                : formatKoboAsNaira(savedSale.balance_kobo)}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleRecordAnother}
            className="w-full rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark"
          >
            Record another sale
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            {onClose ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    router.push(`/sales/${savedSale.id}`);
                  }}
                  className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal hover:bg-mint-soft"
                >
                  View sale
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-forest px-4 py-2.5 text-xs font-bold text-white transition hover:bg-forest-dark"
                >
                  Done
                </button>
              </>
            ) : (
              <>
                <Link
                  href={`/sales/${savedSale.id}`}
                  className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal hover:bg-mint-soft"
                >
                  View sale
                </Link>
                <Link
                  href="/"
                  className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-charcoal hover:bg-mint-soft"
                >
                  Back to Home
                </Link>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (step === "review") {
    const customerLabel =
      selectedCustomer?.name ?? (customerQuery.trim() || "Walk-in customer");

    return (
      <div className="space-y-4 rounded-2xl border border-border bg-white p-5 shadow-xs">
        <button
          type="button"
          onClick={() => {
            setStep("edit");
            setDuplicatePrompt(false);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-charcoal"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Edit details</span>
        </button>

        <div>
          <h2 className="font-heading text-lg font-bold text-charcoal">
            Review &amp; confirm sale
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Nothing is saved until you tap confirm below.
          </p>
        </div>

        <div className="space-y-2 rounded-xl bg-[#f8fbf9] p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-muted">Customer</span>
            <span className="font-semibold text-charcoal">{customerLabel}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted">What was sold</span>
            <span className="text-right font-semibold text-charcoal">
              {resolvedDescription}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Total</span>
            <span className="font-semibold text-charcoal">
              {formatKoboAsNaira(parsedTotalKobo ?? 0)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Paid now</span>
            <span className="font-semibold text-forest">
              {formatKoboAsNaira(parsedPaidKobo ?? 0)}
              {(parsedPaidKobo ?? 0) > 0 ? ` (${method})` : ""}
            </span>
          </div>
          <div className="flex justify-between border-t border-border pt-2">
            <span className="font-semibold text-charcoal">Left to pay</span>
            <span className="font-heading font-bold text-charcoal">
              {previewBalanceKobo === 0
                ? "Paid in full"
                : formatKoboAsNaira(previewBalanceKobo ?? 0)}
            </span>
          </div>
          {dueDate && (previewBalanceKobo ?? 0) > 0 && (
            <div className="flex justify-between text-xs text-muted">
              <span>Agreed due date</span>
              <span>{dueDate}</span>
            </div>
          )}
        </div>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
            {error}
          </p>
        )}

        {duplicatePrompt ? (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-cream p-4">
            <p className="text-sm font-semibold text-charcoal">
              This looks like a sale you already recorded. Save anyway?
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setStep("edit")}
                className="rounded-xl border border-border bg-white px-4 py-2.5 text-xs font-semibold text-charcoal"
              >
                Go back
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleConfirmSave(true)}
                className="rounded-xl bg-forest px-4 py-2.5 text-xs font-bold text-white"
              >
                {saving ? "Saving..." : "Yes, save anyway"}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={() => handleConfirmSave(false)}
            className="w-full rounded-xl bg-forest px-4 py-3.5 text-sm font-bold text-white transition hover:bg-forest-dark disabled:opacity-60"
          >
            {saving ? "Saving sale..." : "Confirm & save sale"}
          </button>
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={handleReview}
      className="space-y-5 rounded-2xl border border-border bg-white p-5 shadow-xs"
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label
            htmlFor="customer-input"
            className="text-sm font-semibold text-charcoal"
          >
            Customer
          </label>
          {selectedCustomer && (
            <button
              type="button"
              onClick={() => {
                setSelectedCustomer(null);
                setCustomerQuery("");
                setCustomerPhone("");
              }}
              className="text-xs font-semibold text-forest hover:underline"
            >
              Change
            </button>
          )}
        </div>
        <input
          id="customer-input"
          type="text"
          autoFocus={autoFocusFirstField}
          value={customerQuery}
          onChange={(event) => {
            setCustomerQuery(event.target.value);
            if (selectedCustomer && event.target.value !== selectedCustomer.name) {
              setSelectedCustomer(null);
            }
          }}
          placeholder="Type name or leave blank for Walk-in customer"
          className="w-full rounded-xl border border-border px-3.5 py-3 text-base text-charcoal outline-none focus:border-forest"
        />

        {!selectedCustomer && suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {suggestions.slice(0, 5).map((customer) => (
              <button
                key={customer.id}
                type="button"
                onClick={() => handleSelectCustomer(customer)}
                className="rounded-full border border-border bg-[#f8fbf9] px-3 py-1 text-xs font-medium text-charcoal transition hover:border-forest hover:bg-mint-soft"
              >
                {customer.name}
              </button>
            ))}
          </div>
        )}

        {!selectedCustomer && customerQuery.trim().length > 0 && (
          <input
            type="tel"
            value={customerPhone}
            onChange={(event) => setCustomerPhone(event.target.value)}
            placeholder="Phone number (optional)"
            className="w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-charcoal outline-none focus:border-forest"
          />
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <span className="block text-sm font-semibold text-charcoal">
            What did you sell?
          </span>
          <div className="flex rounded-lg bg-[#f3f7f5] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setEntryMode("simple")}
              className={toggleClass(entryMode === "simple")}
            >
              Quick total
            </button>
            <button
              type="button"
              onClick={() => setEntryMode("items")}
              className={toggleClass(entryMode === "items")}
            >
              Item list
            </button>
          </div>
        </div>

        {entryMode === "simple" ? (
          <>
            <input
              id="sale-description"
              type="text"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="e.g. Three shirts"
              className="w-full rounded-xl border border-border px-3.5 py-3 text-base text-charcoal outline-none focus:border-forest"
            />
            {itemSuggestions.length > 0 && !description && (
              <div className="flex flex-wrap gap-1.5">
                {itemSuggestions.map((item) => (
                  <button
                    key={item.description}
                    type="button"
                    onClick={() => {
                      setDescription(item.description);
                      if (!totalText) {
                        setTotalText(String(Math.round(item.total_kobo / 100)));
                      }
                    }}
                    className="rounded-full border border-border bg-[#f8fbf9] px-3 py-1 text-xs text-muted transition hover:border-forest hover:text-charcoal"
                  >
                    {item.description} ({formatKoboAsNaira(item.total_kobo)})
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="space-y-2.5 rounded-xl border border-border bg-[#fbfdfc] p-3">
            <p className="text-[11px] text-muted">
              Add each item and price. REKORA calculates the total for you.
            </p>
            {lineItems.map((item, index) => (
              <div
                key={index}
                className="grid grid-cols-[1fr_64px_104px_auto] items-end gap-2"
              >
                <div>
                  {index === 0 && (
                    <label className="mb-1 block text-[11px] font-semibold text-muted">
                      Item
                    </label>
                  )}
                  <input
                    type="text"
                    value={item.name}
                    onChange={(event) =>
                      updateLineItem(index, { name: event.target.value })
                    }
                    placeholder="e.g. Ankara dress"
                    className="w-full rounded-lg border border-border px-2.5 py-2 text-sm text-charcoal outline-none focus:border-forest"
                  />
                </div>
                <div>
                  {index === 0 && (
                    <label className="mb-1 block text-[11px] font-semibold text-muted">
                      Qty
                    </label>
                  )}
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={item.quantity}
                    onChange={(event) =>
                      updateLineItem(index, {
                        quantity: Math.max(1, Number(event.target.value) || 1),
                      })
                    }
                    className="w-full rounded-lg border border-border px-2 py-2 text-sm text-charcoal outline-none focus:border-forest"
                  />
                </div>
                <div>
                  {index === 0 && (
                    <label className="mb-1 block text-[11px] font-semibold text-muted">
                      Price (₦)
                    </label>
                  )}
                  <input
                    type="text"
                    inputMode="decimal"
                    value={item.unitPriceRaw}
                    onChange={(event) =>
                      updateLineItem(index, { unitPriceRaw: event.target.value })
                    }
                    placeholder="15k"
                    className="w-full rounded-lg border border-border px-2.5 py-2 text-sm text-charcoal outline-none focus:border-forest"
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setLineItems((previous) =>
                      previous.length === 1
                        ? previous
                        : previous.filter((_, itemIndex) => itemIndex !== index)
                    )
                  }
                  disabled={lineItems.length === 1}
                  className="mb-0.5 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border text-muted hover:bg-rose-50 hover:text-rose-700 disabled:opacity-40"
                  aria-label={`Remove item ${index + 1}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setLineItems((previous) => [
                  ...previous,
                  { name: "", quantity: 1, unitPriceRaw: "" },
                ])
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-semibold text-charcoal hover:bg-mint-soft"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add item</span>
            </button>
            {lineItemsError && (
              <p className="text-xs font-medium text-rose-700">{lineItemsError}</p>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="sale-total"
            className="block text-sm font-semibold text-charcoal"
          >
            Total (₦)
          </label>
          <input
            id="sale-total"
            type="text"
            inputMode="decimal"
            value={
              entryMode === "items" && parsedTotalKobo !== null
                ? String(Math.round(parsedTotalKobo / 100))
                : totalText
            }
            onChange={(event) => setTotalText(event.target.value)}
            readOnly={entryMode === "items"}
            placeholder="e.g. 45,000 or 45k"
            className={`mt-1.5 w-full rounded-xl border border-border px-3.5 py-3 text-base text-charcoal outline-none focus:border-forest ${
              entryMode === "items" ? "bg-[#f8fbf9] text-muted" : ""
            }`}
          />
          <p className="mt-1 text-xs font-medium text-muted">
            {parsedTotalKobo !== null && parsedTotalKobo > 0
              ? `${formatKoboAsNaira(parsedTotalKobo)}${
                  entryMode === "items" ? " (calculated from items)" : ""
                }`
              : entryMode === "items"
              ? "Total is calculated from items"
              : "Enter the full sale amount"}
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="sale-paid"
              className="text-sm font-semibold text-charcoal"
            >
              Paid so far (₦)
            </label>
            {parsedTotalKobo !== null && parsedTotalKobo > 0 && (
              <button
                type="button"
                onClick={() =>
                  setPaidText(String(Math.round(parsedTotalKobo / 100)))
                }
                className="text-xs font-semibold text-forest hover:underline"
              >
                Paid in full
              </button>
            )}
          </div>
          <input
            id="sale-paid"
            type="text"
            inputMode="decimal"
            value={paidText}
            onChange={(event) => setPaidText(event.target.value)}
            placeholder="0 if nothing paid yet"
            className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-3 text-base text-charcoal outline-none focus:border-forest"
          />
          {previewBalanceKobo !== null && previewBalanceKobo >= 0 && (
            <p className="mt-1 text-xs font-medium text-forest">
              {previewBalanceKobo === 0
                ? "Balance: Paid"
                : `Balance left: ${formatKoboAsNaira(previewBalanceKobo)}`}
            </p>
          )}
        </div>
      </div>

      {(parsedPaidKobo ?? 0) > 0 && (
        <div>
          <span className="block text-sm font-semibold text-charcoal">
            Payment method
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {(["transfer", "cash", "other"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMethod(option)}
                className={paymentMethodClass(method === option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="sale-date"
            className="block text-sm font-semibold text-charcoal"
          >
            Sale date
          </label>
          <input
            id="sale-date"
            type="date"
            value={saleDate}
            onChange={(event) => setSaleDate(event.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-charcoal outline-none focus:border-forest"
          />
        </div>

        {(previewBalanceKobo === null || previewBalanceKobo > 0) && (
          <div>
            <label
              htmlFor="due-date"
              className="block text-sm font-semibold text-charcoal"
            >
              Agreed due date (optional)
            </label>
            <input
              id="due-date"
              type="date"
              value={dueDate}
              min={saleDate}
              onChange={(event) => setDueDate(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-charcoal outline-none focus:border-forest"
            />
          </div>
        )}
      </div>

      <div>
        <label
          htmlFor="sale-note"
          className="block text-sm font-semibold text-charcoal"
        >
          Note (optional)
        </label>
        <input
          id="sale-note"
          type="text"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="e.g. Balance on delivery"
          className="mt-1.5 w-full rounded-xl border border-border px-3.5 py-2.5 text-sm text-charcoal outline-none focus:border-forest"
        />
      </div>

      {error && (
        <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
          {error}
        </p>
      )}

      <button
        type="submit"
        className="w-full rounded-xl bg-forest px-4 py-3.5 text-sm font-bold text-white transition hover:bg-forest-dark"
      >
        Review sale
      </button>
    </form>
  );
}
