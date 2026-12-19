import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { StatusBadge } from "@/components/status-badge";
import { getDashboardData, listOwing } from "@/lib/data/repository";
import { formatCalendarDate } from "@/lib/dates";
import { formatKoboAsNaira } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function OwingPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string }>;
}) {
  const dashboard = await getDashboardData();
  if (dashboard.mode === "supabase" && !dashboard.authenticated) {
    redirect("/sign-in");
  }

  const params = await searchParams;
  const sort = params.sort === "oldest" ? "oldest" : "biggest";
  const owingSales = await listOwing(sort);
  const totalOwedKobo = owingSales.reduce(
    (sum, s) => sum + Number(s.balance_kobo),
    0
  );

  return (
    <AppShell
      businessName={dashboard.business?.name}
      isDemoMode={dashboard.mode === "demo"}
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-heading text-xl font-bold text-charcoal">
              Who owes you
            </h1>
            <p className="mt-1 text-sm text-muted">
              {owingSales.length > 0
                ? `${formatKoboAsNaira(totalOwedKobo)} left across ${
                    owingSales.length
                  } ${owingSales.length === 1 ? "sale" : "sales"}.`
                : "Nobody owes you right now."}
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <Link
            href="/owing?sort=biggest"
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              sort === "biggest"
                ? "bg-forest text-white"
                : "border border-border bg-white text-muted hover:text-charcoal"
            }`}
          >
            Biggest first
          </Link>
          <Link
            href="/owing?sort=oldest"
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              sort === "oldest"
                ? "bg-forest text-white"
                : "border border-border bg-white text-muted hover:text-charcoal"
            }`}
          >
            Oldest first
          </Link>
        </div>

        {owingSales.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-white p-6 text-center">
            <p className="text-sm font-semibold text-charcoal">
              All your recorded sales are paid up.
            </p>
            <Link
              href="/sales/new"
              className="mt-3 inline-block rounded-xl bg-forest px-4 py-2.5 text-xs font-bold text-white"
            >
              Record a new sale
            </Link>
          </div>
        ) : (
          <div className="space-y-2.5">
            {owingSales.map((sale) => (
              <Link
                key={sale.id}
                href={`/sales/${sale.id}`}
                className="block rounded-2xl border border-border bg-white p-4 transition hover:border-forest/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-heading text-sm font-bold text-charcoal">
                      {sale.customer_name}
                    </p>
                    <p className="mt-0.5 truncate text-sm text-muted">
                      {sale.description}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Sold {formatCalendarDate(sale.sale_date)}
                      {sale.due_date
                        ? ` · Due ${formatCalendarDate(sale.due_date)}`
                        : " · No due date"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <StatusBadge status={sale.status} />
                    <p className="mt-1.5 font-heading text-base font-bold text-charcoal">
                      {formatKoboAsNaira(sale.balance_kobo)}
                    </p>
                    <p className="text-[11px] text-muted">
                      of {formatKoboAsNaira(sale.total_kobo)}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
