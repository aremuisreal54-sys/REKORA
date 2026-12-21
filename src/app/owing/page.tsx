import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Avatar } from "@/components/ui/avatar";
import { DuePill } from "@/components/ui/due-pill";
import { getDashboardData, listOwing } from "@/lib/data/repository";
import { formatCalendarDate, getLagosTodayISO } from "@/lib/dates";
import { diffDaysISO, getDueInfo } from "@/lib/due";
import { formatKoboAsNaira } from "@/lib/money";
import type { SaleWithSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

type Bucket = "all" | "overdue" | "due-soon" | "later" | "no-date";
type ActiveBucket = Exclude<Bucket, "all">;

function parseBucket(raw: string | undefined): Bucket {
  if (
    raw === "overdue" ||
    raw === "due-soon" ||
    raw === "later" ||
    raw === "no-date"
  ) {
    return raw;
  }
  return "all";
}

function bucketFor(sale: SaleWithSummary, today: string): ActiveBucket {
  if (!sale.due_date) return "no-date";
  if (today > sale.due_date) return "overdue";
  if (diffDaysISO(today, sale.due_date) <= 7) return "due-soon";
  return "later";
}

const BUCKETS: Array<{ key: Bucket; label: string }> = [
  { key: "all", label: "All" },
  { key: "overdue", label: "Overdue" },
  { key: "due-soon", label: "Due soon" },
  { key: "later", label: "Later" },
  { key: "no-date", label: "No due date" },
];

export default async function OwingPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; bucket?: string }>;
}) {
  const dashboard = await getDashboardData();
  if (dashboard.mode === "supabase" && !dashboard.authenticated) {
    redirect("/sign-in");
  }

  const params = await searchParams;
  const sort = params.sort === "oldest" ? "oldest" : "biggest";
  const bucket = parseBucket(params.bucket);
  const today = getLagosTodayISO();

  const owingSales = await listOwing(sort);
  const totalOwedKobo = owingSales.reduce(
    (sum, s) => sum + Number(s.balance_kobo),
    0
  );

  const bucketTotals: Record<ActiveBucket, { kobo: number; count: number }> = {
    overdue: { kobo: 0, count: 0 },
    "due-soon": { kobo: 0, count: 0 },
    later: { kobo: 0, count: 0 },
    "no-date": { kobo: 0, count: 0 },
  };
  for (const sale of owingSales) {
    const b = bucketFor(sale, today);
    bucketTotals[b].kobo += Number(sale.balance_kobo);
    bucketTotals[b].count += 1;
  }

  const filtered =
    bucket === "all"
      ? owingSales
      : owingSales.filter((sale) => bucketFor(sale, today) === bucket);

  const customerCount = new Set(owingSales.map((s) => s.customer_id)).size;
  const filteredTotal = filtered.reduce(
    (sum, s) => sum + Number(s.balance_kobo),
    0
  );

  function href(next: { sort?: string; bucket?: Bucket }) {
    const qs = new URLSearchParams();
    const nextSort = next.sort ?? sort;
    const nextBucket = next.bucket ?? bucket;
    if (nextSort !== "biggest") qs.set("sort", nextSort);
    if (nextBucket !== "all") qs.set("bucket", nextBucket);
    const q = qs.toString();
    return q ? `/owing?${q}` : "/owing";
  }

  const bucketCards: Array<{
    key: ActiveBucket;
    label: string;
    valueClass: string;
    barClass: string;
  }> = [
    {
      key: "overdue",
      label: "Overdue",
      valueClass: "text-rose-700",
      barClass: "bg-rose-500",
    },
    {
      key: "due-soon",
      label: "Due soon",
      valueClass: "text-amber-700",
      barClass: "bg-amber-400",
    },
    {
      key: "later",
      label: "Later",
      valueClass: "text-charcoal",
      barClass: "bg-forest/50",
    },
    {
      key: "no-date",
      label: "No due date",
      valueClass: "text-charcoal",
      barClass: "bg-charcoal/30",
    },
  ];

  return (
    <AppShell
      businessName={dashboard.business?.name}
      isDemoMode={dashboard.mode === "demo"}
    >
      <div className="space-y-5">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-charcoal">
            Outstanding balances
          </h1>
          <p className="mt-1 text-sm text-muted">
            {owingSales.length > 0
              ? `${formatKoboAsNaira(totalOwedKobo)} left across ${
                  owingSales.length
                } ${owingSales.length === 1 ? "sale" : "sales"} for ${customerCount} ${
                  customerCount === 1 ? "customer" : "customers"
                }.`
              : "Nobody owes you right now."}
          </p>
        </div>

        {owingSales.length === 0 ? (
          <div className="rounded-3xl border border-border bg-white p-8 text-center shadow-xs">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-mint-soft">
              <CheckCircle2 className="h-6 w-6 text-forest" />
            </span>
            <p className="mt-3 font-heading text-base font-bold text-charcoal">
              All your recorded sales are paid up.
            </p>
            <p className="mt-1 text-sm text-muted">
              When you record a sale with a balance, it shows up here.
            </p>
            <Link
              href="/sales/new"
              className="mt-4 inline-block rounded-xl bg-forest px-4 py-2.5 text-xs font-bold text-white"
            >
              Record a new sale
            </Link>
          </div>
        ) : (
          <>
            {/* Xero-style summary: total + aging buckets as filters */}
            <section className="rounded-2xl border border-border bg-white p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                Total outstanding
              </p>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <p className="font-heading text-3xl font-bold tracking-tight text-charcoal">
                  {formatKoboAsNaira(totalOwedKobo)}
                </p>
                <p className="text-xs text-muted">
                  · {owingSales.length}{" "}
                  {owingSales.length === 1 ? "sale" : "sales"}
                </p>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {bucketCards.map((card) => {
                  const totals = bucketTotals[card.key];
                  const active = bucket === card.key;
                  return (
                    <Link
                      key={card.key}
                      href={href({
                        bucket: active ? "all" : card.key,
                      })}
                      aria-pressed={active}
                      className={`rounded-xl border p-3 transition ${
                        active
                          ? "border-forest bg-mint-soft"
                          : "border-border bg-[#f8fbf9] hover:border-forest/35"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className={`h-1.5 w-1.5 rounded-full ${card.barClass}`} />
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                          {card.label}
                        </p>
                      </div>
                      <p
                        className={`mt-1.5 font-heading text-sm font-bold tracking-tight sm:text-base ${card.valueClass}`}
                      >
                        {formatKoboAsNaira(totals.kobo)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {totals.count} {totals.count === 1 ? "sale" : "sales"}
                      </p>
                    </Link>
                  );
                })}
              </div>
            </section>

            {/* Filter + sort controls */}
            <div className="space-y-2.5">
              <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5">
                {BUCKETS.map((b) => {
                  const active = bucket === b.key;
                  return (
                    <Link
                      key={b.key}
                      href={href({ bucket: b.key })}
                      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                        active
                          ? "bg-forest text-white"
                          : "border border-border bg-white text-muted hover:text-charcoal"
                      }`}
                    >
                      {b.label}
                      {b.key !== "all" && (
                        <span className={active ? "text-mint" : "text-muted"}>
                          {" "}
                          ({bucketTotals[b.key].count})
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-muted">
                  Showing {filtered.length}{" "}
                  {filtered.length === 1 ? "sale" : "sales"} ·{" "}
                  <span className="font-semibold text-charcoal">
                    {formatKoboAsNaira(filteredTotal)}
                  </span>
                </p>
                <div className="flex items-center gap-1 text-xs">
                  <span className="text-muted">Sort</span>
                  {(["biggest", "oldest"] as const).map((option) => (
                    <Link
                      key={option}
                      href={href({ sort: option })}
                      className={`rounded-full px-2.5 py-1 font-semibold transition ${
                        sort === option
                          ? "bg-mint-soft text-forest"
                          : "text-muted hover:text-charcoal"
                      }`}
                    >
                      {option === "biggest" ? "Biggest" : "Oldest"}
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-white p-6 text-center">
                <p className="text-sm font-semibold text-charcoal">
                  Nothing in this group.
                </p>
                <Link
                  href={href({ bucket: "all" })}
                  className="mt-1 inline-block text-xs font-semibold text-forest hover:underline"
                >
                  Show all outstanding sales
                </Link>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-border bg-white">
                <div className="divide-y divide-border">
                  {filtered.map((sale) => {
                    const due = getDueInfo(sale.due_date, today);
                    const paidPct =
                      sale.total_kobo > 0
                        ? Math.min(
                            100,
                            Math.round((Number(sale.paid_kobo) / Number(sale.total_kobo)) * 100)
                          )
                        : 0;
                    return (
                      <Link
                        key={sale.id}
                        href={`/sales/${sale.id}`}
                        className="block px-3.5 py-3.5 transition hover:bg-[#f8fbf9]"
                      >
                        <div className="flex items-start gap-3">
                          <Avatar name={sale.customer_name} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate font-heading text-sm font-bold text-charcoal">
                                  {sale.customer_name}
                                </p>
                                <p className="mt-0.5 truncate text-xs text-muted">
                                  {sale.description}
                                </p>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="font-heading text-base font-bold tracking-tight text-charcoal">
                                  {formatKoboAsNaira(sale.balance_kobo)}
                                </p>
                                <p className="text-[11px] text-muted">
                                  of {formatKoboAsNaira(sale.total_kobo)}
                                </p>
                              </div>
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                              <DuePill tone={due.tone} label={due.label} />
                              <span className="text-[11px] text-muted">
                                Sold {formatCalendarDate(sale.sale_date, today)}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="mt-2.5 ml-13 h-1.5 overflow-hidden rounded-full bg-[#eef3f1]">
                          <div
                            className="h-full rounded-full bg-forest"
                            style={{ width: `${paidPct}%` }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
