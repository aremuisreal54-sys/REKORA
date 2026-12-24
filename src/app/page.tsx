import Link from "next/link";
import { ArrowRight, Clock, Plus, ReceiptText, Wallet } from "lucide-react";
import { AssistantQuickActions } from "@/components/assistant-quick-actions";
import { AppShell } from "@/components/app-shell";
import { BusinessNamePrompt } from "@/components/business-name-prompt";
import { RecordSaleButton } from "@/components/record-sale-button";
import { FrontPage } from "@/components/site/front-page";
import { StatusBadge } from "@/components/status-badge";
import { Avatar } from "@/components/ui/avatar";
import { DuePill } from "@/components/ui/due-pill";
import { SectionTitle } from "@/components/ui/section-title";
import { getDashboardData, getBusinessSummary, listOwing } from "@/lib/data/repository";
import { formatCalendarDate, getLagosTodayISO } from "@/lib/dates";
import { getDueInfo } from "@/lib/due";
import { formatKoboAsNaira } from "@/lib/money";

export const dynamic = "force-dynamic";

function lagosGreeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Lagos",
      hour: "numeric",
      hour12: false,
    }).format(new Date())
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function lagosLongDate(): string {
  return new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
}

export default async function HomePage() {
  const dashboard = await getDashboardData();

  if (dashboard.mode === "supabase" && !dashboard.authenticated) {
    return <FrontPage />;
  }

  const [summary, owingSales] = await Promise.all([
    getBusinessSummary("month"),
    listOwing("biggest"),
  ]);

  const today = getLagosTodayISO();
  const attention = owingSales.slice(0, 3);
  const businessName = dashboard.business?.name ?? null;
  const greeting = lagosGreeting();

  return (
    <AppShell businessName={businessName} isDemoMode={dashboard.mode === "demo"}>
      <div className="space-y-5">
        {/* Greeting + plain-language status (Midday pattern) */}
        <section>
          <p className="text-xs font-medium text-muted">{lagosLongDate()}</p>
          <h1 className="mt-0.5 font-heading text-2xl font-bold tracking-tight text-charcoal">
            {greeting}
            {businessName ? `, ${businessName}` : ""}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {dashboard.totalOwedKobo > 0
              ? `${formatKoboAsNaira(dashboard.totalOwedKobo)} still to collect across ${
                  dashboard.owingCount
                } open ${dashboard.owingCount === 1 ? "sale" : "sales"}.`
              : "All caught up — nothing outstanding right now."}
          </p>
        </section>

        {/* Still to collect + primary actions */}
        <section className="relative overflow-hidden rounded-3xl bg-forest p-5 text-white shadow-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-white/10 blur-2xl"
          />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-mint">
                Still to collect
              </p>
              <p className="mt-1.5 font-heading text-3xl font-bold tracking-tight">
                {dashboard.totalOwedKobo > 0
                  ? formatKoboAsNaira(dashboard.totalOwedKobo)
                  : "₦0"}
              </p>
              <p className="mt-1 text-sm text-mint/95">
                {dashboard.owingCount > 0
                  ? `Across ${dashboard.owingCount} open ${
                      dashboard.owingCount === 1 ? "sale" : "sales"
                    }. You don't have to keep everything in your head.`
                  : "Record your next sale in a few taps."}
              </p>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/10">
              <Clock className="h-5 w-5 text-mint" />
            </span>
          </div>

          <div className="relative mt-4 flex flex-wrap gap-2.5">
            <RecordSaleButton className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-forest shadow-xs transition hover:bg-mint-soft active:scale-[0.99]">
              <Plus className="h-4 w-4 stroke-[2.5]" />
              <span>Record a sale</span>
            </RecordSaleButton>
            <Link
              href="/owing"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-forest-dark/40 px-4 py-3 text-sm font-semibold text-white transition hover:bg-forest-dark/70"
            >
              <span>View owing</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <AssistantQuickActions />
        </section>

        {!businessName && <BusinessNamePrompt currentName={null} />}

        {/* This month strip: money in, sales, still owed */}
        <section className="rounded-2xl border border-border bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                This month
              </p>
              <p className="font-heading text-sm font-bold text-charcoal">
                {summary.periodLabel}
              </p>
            </div>
            <Link
              href="/summary"
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-forest transition hover:bg-mint-soft"
            >
              Business summary
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-3.5 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#f8fbf9] p-3">
              <div className="flex items-center gap-1.5 text-muted">
                <ReceiptText className="h-3.5 w-3.5" />
                <p className="text-[11px] font-semibold uppercase tracking-wide">
                  Sales
                </p>
              </div>
              <p className="mt-1.5 font-heading text-lg font-bold tracking-tight text-charcoal">
                {formatKoboAsNaira(summary.salesKobo)}
              </p>
              <p className="mt-0.5 text-[11px] text-muted">
                {summary.salesCount}{" "}
                {summary.salesCount === 1 ? "sale" : "sales"} recorded
              </p>
            </div>
            <div className="rounded-xl bg-mint-soft p-3">
              <div className="flex items-center gap-1.5 text-forest">
                <Wallet className="h-3.5 w-3.5" />
                <p className="text-[11px] font-semibold uppercase tracking-wide">
                  Collected
                </p>
              </div>
              <p className="mt-1.5 font-heading text-lg font-bold tracking-tight text-forest">
                {formatKoboAsNaira(summary.collectedKobo)}
              </p>
              <p className="mt-0.5 text-[11px] text-forest/70">
                Payments received
              </p>
            </div>
          </div>

          <Link
            href="/owing"
            className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5 transition hover:border-forest/35"
          >
            <span className="text-xs text-muted">
              Still owed across {summary.openCount} open{" "}
              {summary.openCount === 1 ? "sale" : "sales"}
            </span>
            <span className="shrink-0 font-heading text-sm font-bold text-charcoal">
              {formatKoboAsNaira(summary.outstandingKobo)}
            </span>
          </Link>
        </section>

        {/* Needs attention (Xero-style outstanding preview) */}
        {attention.length > 0 && (
          <section className="space-y-2.5">
            <SectionTitle
              title="Needs attention"
              action={
                <Link
                  href="/owing"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
                >
                  View all ({dashboard.owingCount})
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            />
            <div className="space-y-2">
              {attention.map((sale) => {
                const due = getDueInfo(sale.due_date, today);
                return (
                  <Link
                    key={sale.id}
                    href={`/sales/${sale.id}`}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-white p-3.5 transition hover:border-forest/35"
                  >
                    <Avatar name={sale.customer_name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-heading text-sm font-bold text-charcoal">
                        {sale.customer_name}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted">
                        {sale.description}
                      </p>
                      <DuePill
                        tone={due.tone}
                        label={due.label}
                        className="mt-1.5"
                      />
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-heading text-sm font-bold text-charcoal">
                        {formatKoboAsNaira(sale.balance_kobo)}
                      </p>
                      <p className="text-[11px] text-muted">
                        of {formatKoboAsNaira(sale.total_kobo)}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        {/* Recent sales (Wave/Xero list) */}
        <section className="space-y-2.5">
          <SectionTitle
            title="Recent sales"
            action={
              <RecordSaleButton className="inline-flex items-center gap-1 rounded-full bg-mint-soft px-3 py-1.5 text-xs font-semibold text-forest transition hover:bg-mint">
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                New sale
              </RecordSaleButton>
            }
          />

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
            <div className="overflow-hidden rounded-2xl border border-border bg-white">
              <div className="divide-y divide-border">
                {dashboard.recentSales.map((sale) => (
                  <Link
                    key={sale.id}
                    href={`/sales/${sale.id}`}
                    className="flex items-center gap-3 px-3.5 py-3 transition hover:bg-[#f8fbf9]"
                  >
                    <Avatar name={sale.customer_name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-charcoal">
                        {sale.customer_name}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {sale.description} · {formatCalendarDate(sale.sale_date)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-heading text-sm font-bold text-charcoal">
                        {formatKoboAsNaira(sale.total_kobo)}
                      </p>
                      <div className="mt-0.5 flex justify-end">
                        <StatusBadge status={sale.status} />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
