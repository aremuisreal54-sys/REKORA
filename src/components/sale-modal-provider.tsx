"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { getSaleFormBootstrapAction } from "@/app/actions";
import { reportError } from "@/lib/monitoring";
import { RecordSaleForm } from "./record-sale-form";

type SaleBootstrap = Awaited<ReturnType<typeof getSaleFormBootstrapAction>>;

interface SaleModalContextValue {
  openSaleModal: (options?: { customerId?: string }) => void;
  closeSaleModal: () => void;
}

const SaleModalContext = createContext<SaleModalContextValue | null>(null);

export function useSaleModal(): SaleModalContextValue {
  const value = useContext(SaleModalContext);
  if (!value) {
    throw new Error("useSaleModal must be used inside SaleModalProvider");
  }
  return value;
}

/**
 * One host for the Record-a-sale sheet, mounted in the root layout. Any screen
 * can open it without navigating away, so the list behind it stays in place.
 */
export function SaleModalProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [customerId, setCustomerId] = useState<string | undefined>();
  const [bootstrap, setBootstrap] = useState<SaleBootstrap | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const openSaleModal = useCallback((options?: { customerId?: string }) => {
    setCustomerId(options?.customerId);
    setOpen(true);
  }, []);

  const closeSaleModal = useCallback(() => {
    setOpen(false);
    setBootstrap(null);
    setLoadError(null);
  }, []);

  useEffect(() => {
    if (!open) return;

    let active = true;
    setLoading(true);
    setLoadError(null);

    getSaleFormBootstrapAction(customerId)
      .then((data) => {
        if (active) setBootstrap(data);
      })
      .catch((error) => {
        reportError(error, { source: "sale-modal-bootstrap" });
        if (active) setLoadError("Could not open the sale form. Please try again.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open, customerId]);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeSaleModal();
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, closeSaleModal]);

  const handleSaved = useCallback(() => {
    // Refresh the screen behind the sheet so totals update the moment a sale lands.
    router.refresh();
  }, [router]);

  const value = useMemo(
    () => ({ openSaleModal, closeSaleModal }),
    [openSaleModal, closeSaleModal]
  );

  return (
    <SaleModalContext.Provider value={value}>
      {children}

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Record a sale"
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
        >
          <button
            type="button"
            aria-label="Close sale form"
            onClick={closeSaleModal}
            className="absolute inset-0 h-full w-full bg-charcoal/40 backdrop-blur-[2px]"
          />

          <div className="relative z-10 flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[90vh] sm:rounded-3xl">
            <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3.5">
              <div>
                <h2 className="font-heading text-base font-bold text-charcoal">
                  Record a sale
                </h2>
                <p className="mt-0.5 text-[11px] text-muted">
                  Type 45k and we&apos;ll read it as ₦45,000.
                </p>
              </div>
              <button
                type="button"
                onClick={closeSaleModal}
                aria-label="Close"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted transition hover:bg-mint-soft hover:text-charcoal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain px-4 py-4">
              {loading && (
                <div className="space-y-3 py-2" aria-label="Loading sale form">
                  <div className="h-11 animate-pulse rounded-xl bg-[#f1f5f3]" />
                  <div className="h-11 animate-pulse rounded-xl bg-[#f1f5f3]" />
                  <div className="h-24 animate-pulse rounded-xl bg-[#f1f5f3]" />
                </div>
              )}

              {!loading && loadError && (
                <div className="space-y-3 py-4 text-center">
                  <p className="text-sm font-medium text-rose-800">{loadError}</p>
                  <button
                    type="button"
                    onClick={closeSaleModal}
                    className="rounded-xl bg-forest px-4 py-2.5 text-sm font-bold text-white"
                  >
                    Go back
                  </button>
                </div>
              )}

              {!loading && !loadError && bootstrap && (
                <RecordSaleForm
                  initialCustomers={bootstrap.customers}
                  itemSuggestions={bootstrap.itemSuggestions}
                  preselectedCustomer={bootstrap.preselectedCustomer}
                  autoFocusFirstField
                  onSaved={handleSaved}
                  onClose={closeSaleModal}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </SaleModalContext.Provider>
  );
}
