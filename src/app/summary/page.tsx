import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Clock, ReceiptText } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Avatar } from "@/components/ui/avatar";
import { SectionTitle } from "@/components/ui/section-title";
import { StatTile } from "@/components/ui/stat-tile";
import { getBusinessSummary, getDashboardData } from "@/lib/data/repository";
import { paymentMethodLabel } from "@/lib/activity";
import { formatKoboAsNaira } from "@/lib/money";
import {
  parseSummaryPeriod,
  summaryHeadline,
  type SummaryPeriod,
} from "@/lib/summary";

export const dynamic = "force-dynamic";

const PERIOD_TABS: Array<{ key: SummaryPeriod; label: string; query: string }> = [
  { key: "month", label: "This month", query: "" },
  { key: "last-month", label: "Last month", query: "?period=last-month" },
  { key: "all", label: "All time", query: "?period=all" },
];

export default async function SummaryPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const dashboard = await getDashboardData();
  if (dashboard.mode === "supabase" && !dashboard.authenticated) {
    redirect("/sign-in");
  }

  const params = await searchParams;
  const period = parseSummaryPeriod(params.period);
  const summary = await getBusinessSummary(period);

  const maxSeries = Math.max(
    1,
    ...summary.series.map((point) => Math.max(point.salesKobo, point.collectedKobo))
  );
  const maxMethod = Math.max(
    1,
    ...summary.methodSplit.map((row) => row.totalKobo)
  );
  const totalMethodKobo = summary.methodSplit.reduce(
    (sum, row) => sum + row.totalKobo,
    0
  );
  const collectionRate =
    summary.salesKobo > 0
      ? Math.min(100, Math.round((summary.collectedKobo / summary.salesKobo) * 100))
      : 0;

  return (
    <AppShell
      businessName={dashboard.business?.name}
      isDemoMode={dashboard.mode === "demo"}
    >
      <div className="space-y-5">
        <div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-charcoal">
            Business summary
          </h1>
          <p className="mt-1 text-sm text-muted">
            A plain-language view of what you sold and collected.
          </p>
        </div>

        <div className="flex rounded-xl bg-[#eef3f1] p-1 text-xs font-semibold">
          {PERIOD_TABS.map((tab) => {
            const active = period === tab.key;
            return (
              <Link
                key={tab.key}
                href={`/summary${tab.query}`}
                aria-current={active ? "page" : undefined}
                className={`flex-1 rounded-lg px-3 py-2 text-center transition ${
                  active
                    ? "bg-white text-charcoal shadow-xs"
                    : "text-muted hover:text-charcoal"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>

        <section className="rounded-2xl border border-border bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
            {summary.periodLabel}
          </p>
          <p className="mt-1 font-heading text-base font-bold leading-snug text-charcoal">
            {summaryHeadline(summary)}
          </p>
          {summary.salesKobo > 0 && (
            <div className="mt-3">
              <div className="flex items-center justify-between text-[11px] font-semibold text-muted">
                <span>Collected against sales</span>
                <span className="text-forest">{collectionRate}%</span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#eef3f1]">
                <div
                  className="h-full rounded-full bg-forest"
                  style={{ width: `${collectionRate}%` }}
                />
              </div>
            </div>
          )}
        </section>

        <section className="grid grid-cols-2 gap-3">
          <StatTile
            label="Sales"
            value={formatKoboAsNaira(summary.salesKobo)}
            hint={`${summary.salesCount} ${
              summary.salesCount === 1 ? "sale" : "sales"
            } recorded`}
          />
          <StatTile
            label="Collected"
            value={formatKoboAsNaira(summary.collectedKobo)}
            hint={
              summary.refundsKobo > 0
                ? `After ${formatKoboAsNaira(summary.refundsKobo)} refunded`
                : "Payments received"
            }
            tone="positive"
          />
          <StatTile
            label="Still owed"
            value={formatKoboAsNaira(summary.outstandingKobo)}
            hint={`${summary.openCount} open ${
              summary.openCount === 1 ? "sale" : "sales"
            }`}
            href="/owing"
            tone={summary.outstandingKobo > 0 ? "warning" : "default"}
          />
          <StatTile
            label="Overdue"
            value={formatKoboAsNaira(summary.overdueKobo)}
            hint={`${summary.overdueCount} past due ${
              summary.overdueCount === 1 ? "sale" : "sales"
            }`}
            href="/owing?bucket=overdue"
            tone={summary.overdueKobo > 0 ? "danger" : "default"}
          />
        </section>

        <section className="rounded-2xl border border-border bg-white p-4 shadow-xs">
          <SectionTitle title="Sales vs collected" />
          <div className="mt-2 flex items-center gap-3 text-[11px] font-medium text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-forest" />
              Sales
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#8fd6b4]" />
              Collected
            </span>
          </div>

          {summary.series.every((p) => p.salesKobo === 0 && p.collectedKobo === 0) ? (
            <p className="mt-5 rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted">
              No sales or payments in this period yet.
            </p>
          ) : (
            <div className="mt-4 flex items-end gap-2">
              {summary.series.map((point) => {
                const salesHeight =
                  point.salesKobo > 0
                    ? Math.max(4, Math.round((point.salesKobo / maxSeries) * 100))
                    : 0;
                const collectedHeight =
                  point.collectedKobo > 0
                    ? Math.max(
                        4,
                        Math.round((point.collectedKobo / maxSeries) * 100)
                      )
                    : 0;
                return (
                  <div
                    key={point.label}
                    className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
                  >
                    <div className="flex h-28 w-full items-end justify-center gap-1">
                      <div
                        title={`${point.label} sales: ${formatKoboAsNaira(
                          point.salesKobo
                        )}`}
                        className="w-1/3 max-w-5 rounded-t-md bg-forest"
                        style={{ height: `${salesHeight}%` }}
                      />
                      <div
                        title={`${point.label} collected: ${formatKoboAsNaira(
                          point.collectedKobo
                        )}`}
                        className="w-1/3 max-w-5 rounded-t-md bg-[#8fd6b4]"
                        style={{ height: `${collectedHeight}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-medium text-muted">
                      {point.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="space-y-2.5">
          <SectionTitle title="Top customers" />
          {summary.topCustomers.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border bg-white p-5 text-center text-xs text-muted">
              No customer sales in this period yet.
            </p>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-white">
              <div className="divide-y divide-border">
                {summary.topCustomers.map((customer, index) => (
                  <Link
                    key={customer.customerId}
                    href={`/customers/${customer.customerId}`}
                    className="flex items-center gap-3 px-3.5 py-3 transition hover:bg-[#f8fbf9]"
                  >
                    <span className="w-4 shrink-0 text-center font-heading text-xs font-bold text-muted">
                      {index + 1}
                    </span>
                    <Avatar name={customer.name} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-charcoal">
                        {customer.name}
                      </p>
                      <p className="text-xs text-muted">
                        {customer.salesCount}{" "}
                        {customer.salesCount === 1 ? "sale" : "sales"}
                        {customer.owedKobo > 0
                          ? ` · owes ${formatKoboAsNaira(customer.owedKobo)}`
                          : " · settled"}
                      </p>
                    </div>
                    <p className="shrink-0 font-heading text-sm font-bold text-charcoal">
                      {formatKoboAsNaira(customer.salesKobo)}
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-white p-4 shadow-xs">
          <SectionTitle title="How payments came in" />
          {totalMethodKobo === 0 ? (
            <p className="mt-3 text-xs text-muted">
              No payments collected in this period.
            </p>
          ) : (
            <div className="mt-3 space-y-3">
              {summary.methodSplit.map((row) => {
                const pct =
                  totalMethodKobo > 0
                    ? Math.round((row.totalKobo / totalMethodKobo) * 100)
                    : 0;
                return (
                  <div key={row.method}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-charcoal">
                        {paymentMethodLabel(row.method)}
                      </span>
                      <span className="text-muted">
                        {formatKoboAsNaira(row.totalKobo)} · {pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[#eef3f1]">
                      <div
                        className={`h-full rounded-full ${
                          row.method === "transfer"
                            ? "bg-forest"
                            : row.method === "cash"
                            ? "bg-[#8fd6b4]"
                            : "bg-amber-300"
                        }`}
                        style={{
                          width: `${
                            row.totalKobo > 0
                              ? Math.max(3, Math.round((row.totalKobo / maxMethod) * 100))
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <p className="px-1 text-[11px] leading-relaxed text-muted">
          Totals use your recorded sales and payments in whole naira, grouped by
          Africa/Lagos calendar dates. Cancelled sales and reversed payments are
          left out. Still owed and overdue always reflect everything open today.
        </p>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/owing"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 py-2.5 text-xs font-semibold text-charcoal hover:bg-mint-soft"
          >
            <Clock className="h-3.5 w-3.5 text-forest" />
            Outstanding balances
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/notifications"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 py-2.5 text-xs font-semibold text-charcoal hover:bg-mint-soft"
          >
            <ReceiptText className="h-3.5 w-3.5 text-forest" />
            Recent activity
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
