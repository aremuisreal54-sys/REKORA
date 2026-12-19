import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Plus, Users, Clock } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { BusinessNamePrompt } from "@/components/business-name-prompt";
import { StatusBadge } from "@/components/status-badge";
import { getDashboardData } from "@/lib/data/repository";
import { formatCalendarDate } from "@/lib/dates";
import { formatKoboAsNaira } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const dashboard = await getDashboardData();

  if (dashboard.mode === "supabase" && !dashboard.authenticated) {
    redirect("/sign-in");
  }

  return (
    <AppShell
      businessName={dashboard.business?.name}
      isDemoMode={dashboard.mode === "demo"}
    >
      <div className="space-y-5">
        {/* Hero / Primary Action */}
        <section className="rounded-2xl bg-forest p-5 text-white shadow-sm">
          <p className="text-xs font-medium text-mint">
            Your business, in good hands
          </p>
          <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight">
            {dashboard.totalOwedKobo > 0
              ? `${formatKoboAsNaira(dashboard.totalOwedKobo)} still to collect`
              : "All caught up"}
          </h1>
          <p className="mt-1 text-sm text-mint/95">
            {dashboard.owingCount > 0
              ? `Across ${dashboard.owingCount} open ${
                  dashboard.owingCount === 1 ? "sale" : "sales"
                }. You don't have to keep everything in your head.`
              : "Record your next sale in a few taps."}
          </p>

          <div className="mt-4 flex flex-wrap gap-2.5">
            <Link
              href="/sales/new"
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-forest shadow-xs transition hover:bg-mint-soft active:scale-[0.99]"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Record a sale</span>
            </Link>
            <Link
              href="/owing"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-forest-dark/40 px-4 py-3 text-sm font-semibold text-white transition hover:bg-forest-dark/70"
            >
              <Clock className="h-4 w-4" />
              <span>Owing ({dashboard.owingCount})</span>
            </Link>
          </div>
        </section>

        {!dashboard.business?.name && (
          <BusinessNamePrompt currentName={null} />
        )}

        {/* Quick links */}
        <section className="grid grid-cols-2 gap-3">
          <Link
            href="/owing"
            className="flex items-center justify-between rounded-2xl border border-border bg-white p-4 transition hover:border-forest/40"
          >
            <div>
              <p className="text-xs font-medium text-muted">Owing list</p>
              <p className="mt-0.5 font-heading text-base font-bold text-charcoal">
                {formatKoboAsNaira(dashboard.totalOwedKobo)}
              </p>
            </div>
            <ArrowRight className="h-4 w-4 text-forest" />
          </Link>

          <Link
            href="/customers"
            className="flex items-center justify-between rounded-2xl border border-border bg-white p-4 transition hover:border-forest/40"
          >
            <div>
              <p className="text-xs font-medium text-muted">Customers</p>
              <p className="mt-0.5 font-heading text-base font-bold text-charcoal">
                View history
              </p>
            </div>
            <Users className="h-4 w-4 text-forest" />
          </Link>
        </section>

        {/* Recent sales */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-base font-bold text-charcoal">
              Recent sales
            </h2>
            <Link
              href="/sales/new"
              className="text-xs font-semibold text-forest hover:underline"
            >
              + New sale
            </Link>
          </div>

          {dashboard.recentSales.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-white p-6 text-center">
              <p className="text-sm font-medium text-charcoal">
                No sales recorded yet.
              </p>
              <p className="mt-1 text-xs text-muted">
                Tap &ldquo;Record a sale&rdquo; to log your first order.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {dashboard.recentSales.map((sale) => (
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
                        {formatCalendarDate(sale.sale_date)}
                        {sale.due_date ? ` · Due ${formatCalendarDate(sale.due_date)}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <StatusBadge status={sale.status} />
                      <p className="mt-1.5 font-heading text-sm font-bold text-charcoal">
                        {formatKoboAsNaira(sale.total_kobo)}
                      </p>
                      {sale.balance_kobo > 0 && sale.status_flag === "active" && (
                        <p className="text-xs font-medium text-forest">
                          {formatKoboAsNaira(sale.balance_kobo)} left
                        </p>
                      )}
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
