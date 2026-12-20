"use client";

import { useSaleModal } from "./sale-modal-provider";

/**
 * Opens the quick Record-a-sale sheet in place. Used by the Home hero, the
 * bottom navigation and any screen that wants to add a sale without a page
 * change.
 */
export function RecordSaleButton({
  children,
  className,
  customerId,
}: {
  children: React.ReactNode;
  className?: string;
  customerId?: string;
}) {
  const { openSaleModal } = useSaleModal();

  return (
    <button
      type="button"
      onClick={() => openSaleModal({ customerId })}
      className={className}
    >
      {children}
    </button>
  );
}
