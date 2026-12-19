"use client";

import { useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { formatKoboAsNaira } from "@/lib/money";
import type { CustomerWithSummary } from "@/lib/types";

export function CustomersListClient({
  initialCustomers,
}: {
  initialCustomers: CustomerWithSummary[];
}) {
  const [query, setQuery] = useState("");

  const filtered = initialCustomers.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      (c.phone?.toLowerCase().includes(q) ?? false)
    );
  });

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search customer name or phone"
          className="w-full rounded-xl border border-border bg-white py-3 pr-4 pl-10 text-sm text-charcoal outline-none focus:border-forest"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-white p-6 text-center">
          <p className="text-sm font-medium text-charcoal">
            No matching customers found.
          </p>
          <p className="mt-1 text-xs text-muted">
            New customers are created automatically when you record a sale.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((customer) => (
            <Link
              key={customer.id}
              href={`/customers/${customer.id}`}
              className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-white p-4 transition hover:border-forest/40"
            >
              <div className="min-w-0">
                <p className="truncate font-heading text-sm font-bold text-charcoal">
                  {customer.name}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {customer.phone ? `${customer.phone} · ` : ""}
                  {customer.sales_count}{" "}
                  {customer.sales_count === 1 ? "sale" : "sales"}
                </p>
              </div>
              <div className="shrink-0 text-right">
                {customer.total_owed_kobo > 0 ? (
                  <>
                    <p className="font-heading text-sm font-bold text-charcoal">
                      {formatKoboAsNaira(customer.total_owed_kobo)}
                    </p>
                    <p className="text-[11px] font-medium text-forest">
                      still to pay
                    </p>
                  </>
                ) : (
                  <span className="rounded-full bg-mint-soft px-2.5 py-0.5 text-xs font-semibold text-forest">
                    Settled
                  </span>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
