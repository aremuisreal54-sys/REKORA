"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, Users } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { formatKoboAsNaira } from "@/lib/money";
import type { CustomerWithSummary } from "@/lib/types";

type Filter = "all" | "owing" | "settled";

export function CustomersListClient({
  initialCustomers,
}: {
  initialCustomers: CustomerWithSummary[];
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const totalOwedKobo = useMemo(
    () =>
      initialCustomers.reduce(
        (sum, customer) => sum + Number(customer.total_owed_kobo ?? 0),
        0
      ),
    [initialCustomers]
  );
  const owingCount = useMemo(
    () =>
      initialCustomers.filter((customer) => Number(customer.total_owed_kobo) > 0)
        .length,
    [initialCustomers]
  );

  const filtered = initialCustomers.filter((c) => {
    const q = query.trim().toLowerCase();
    if (q) {
      const matches =
        c.name.toLowerCase().includes(q) ||
        (c.phone?.toLowerCase().includes(q) ?? false);
      if (!matches) return false;
    }
    if (filter === "owing") return Number(c.total_owed_kobo) > 0;
    if (filter === "settled") return Number(c.total_owed_kobo) <= 0;
    return true;
  });

  const FILTERS: Array<{ key: Filter; label: string }> = [
    { key: "all", label: `All (${initialCustomers.length})` },
    { key: "owing", label: `Owing (${owingCount})` },
    { key: "settled", label: `Settled (${initialCustomers.length - owingCount})` },
  ];

  return (
    <div className="space-y-4">
      {/* Zoho Books-style customer summary strip */}
      <section className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-border bg-white p-3.5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Customers
          </p>
          <p className="mt-1.5 font-heading text-xl font-bold tracking-tight text-charcoal">
            {initialCustomers.length}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {owingCount} with a balance
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-white p-3.5 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            Total owed to you
          </p>
          <p className="mt-1.5 font-heading text-xl font-bold tracking-tight text-charcoal">
            {formatKoboAsNaira(totalOwedKobo)}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            Across all open sales
          </p>
        </div>
      </section>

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

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5">
        {FILTERS.map((item) => {
          const active = filter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              aria-pressed={active}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-forest text-white"
                  : "border border-border bg-white text-muted hover:text-charcoal"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-white p-7 text-center">
          <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-mint-soft text-forest">
            <Users className="h-5 w-5" />
          </span>
          <p className="mt-2.5 text-sm font-semibold text-charcoal">
            {query.trim()
              ? "No matching customers found."
              : filter === "owing"
              ? "Nobody owes you right now."
              : filter === "settled"
              ? "No settled customers yet."
              : "No customers yet."}
          </p>
          <p className="mt-1 text-xs text-muted">
            New customers are created automatically when you record a sale.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-white">
          <div className="divide-y divide-border">
            {filtered.map((customer) => (
              <Link
                key={customer.id}
                href={`/customers/${customer.id}`}
                className="flex items-center gap-3 px-3.5 py-3.5 transition hover:bg-[#f8fbf9]"
              >
                <Avatar name={customer.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-heading text-sm font-bold text-charcoal">
                    {customer.name}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {customer.phone ? `${customer.phone} · ` : ""}
                    {customer.sales_count}{" "}
                    {customer.sales_count === 1 ? "sale" : "sales"}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  {Number(customer.total_owed_kobo) > 0 ? (
                    <>
                      <p className="font-heading text-sm font-bold text-charcoal">
                        {formatKoboAsNaira(customer.total_owed_kobo)}
                      </p>
                      <p className="text-[11px] font-semibold text-amber-700">
                        still to pay
                      </p>
                    </>
                  ) : (
                    <span className="rounded-full border border-mint bg-mint-soft px-2.5 py-0.5 text-[11px] font-semibold text-forest">
                      Settled
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
