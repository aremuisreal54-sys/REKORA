import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  ArrowDownLeft,
  Plus,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { RecordSaleButton } from "@/components/record-sale-button";
import { StatusBadge } from "@/components/status-badge";
import { Avatar } from "@/components/ui/avatar";
import { DuePill } from "@/components/ui/due-pill";
import { paymentMethodLabel } from "@/lib/activity";
import { getCustomerDetail, getDashboardData } from "@/lib/data/repository";
import { formatCalendarDate, getLagosTodayISO } from "@/lib/dates";
import { getDueInfo } from "@/lib/due";
import { formatKoboAsNaira } from "@/lib/money";

export const dynamic = "force-dynamic";

type ProfileTab = "sales" | "payments";

function parseTab(raw: string | undefined): ProfileTab {
  return raw === "payments" ? "payments" : "sales";
}

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const dashboard = await getDashboardData();
  if (dashboard.mode === "supabase" && !dashboard.authenticated) {
    redirect("/sign-in");
  }

  const { id } = await params;
  const query = await searchParams;
  const tab = parseTab(query.tab);
  const detail = await getCustomerDetail(id);
  if (!detail) {
    notFound();
  }

  const { customer, sales, payments } = detail;
  const today = getLagosTodayISO();

  const activeSales = sales.filter((sale) => sale.status_flag === "active");
  const totalSoldKobo = activeSales.reduce(
    (sum, sale) => sum + Number(sale.total_kobo),
    0
  );
  const totalCollectedKobo = payments
    .filter((payment) => !payment.reversed)
    .reduce(
      (sum, payment) =>
        sum +
        (payment.kind === "refund"
          ? -Number(payment.amount_kobo)
          : Number(payment.amount_kobo)),
      0
    );
  const openSales = activeSales.filter((sale) => Number(sale.balance_kobo) > 0);
  const nextDueSale = [...openSales]
    .filter((sale) => sale.due_date)
    .sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""))[0];
  const nextDueInfo = nextDueSale
    ? getDueInfo(nextDueSale.due_date, today)
    : null;

  return (
    <AppShell
      businessName={dashboard.business?.name}
      isDemoMode={dashboard.mode === "demo"}
    >
      <div className="space-y-5">
        <Link
          href="/customers"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-charcoal"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>All customers</span>
        </Link>

        {/* Zoho Books-style customer header */}
        <section className="rounded-2xl border border-border bg-white p-5 shadow-xs">
          <div className="flex items-start gap-3.5">
            <Avatar name={customer.name} size="lg" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-heading text-xl font-bold text-charcoal">
                {customer.name}
              </h1>
              {customer.phone && (
                <p className="mt-0.5 text-sm text-muted">{customer.phone}</p>
              )}
              <p className="mt-0.5 text-[11px] text-muted">
                Customer since {formatCalendarDate(customer.created_at.slice(0, 10), today)}
              </p>
            </div>
            <RecordSaleButton
              customerId={customer.id}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-forest px-3.5 py-2 text-xs font-bold text-white hover:bg-forest-dark"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New sale</span>
            </RecordSaleButton>
          </div>

          {customer.notes && (
            <p className="mt-3 rounded-xl bg-cream px-3.5 py-2.5 text-xs leading-relaxed text-charcoal">
              {customer.notes}
            </p>
          )}

          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-cream p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                Still owed
              </p>
              <p className="mt-1 font-heading text-base font-bold tracking-tight text-charcoal sm:text-lg">
                {customer.total_owed_kobo > 0
                  ? formatKoboAsNaira(customer.total_owed_kobo)
                  : "₦0"}
              </p>
              <p className="mt-0.5 text-[10px] text-muted">
                {openSales.length === 0
                  ? "All settled"
                  : `${openSales.length} open ${
                      openSales.length === 1 ? "sale" : "sales"
                    }`}
              </p>
            </div>
            <div className="rounded-xl bg-[#f8fbf9] p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                Total sold
              </p>
              <p className="mt-1 font-heading text-base font-bold tracking-tight text-charcoal sm:text-lg">
                {formatKoboAsNaira(totalSoldKobo)}
              </p>
              <p className="mt-0.5 text-[10px] text-muted">
                {activeSales.length}{" "}
                {activeSales.length === 1 ? "sale" : "sales"}
              </p>
            </div>
            <div className="rounded-xl bg-mint-soft p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-forest">
                Collected
              </p>
              <p className="mt-1 font-heading text-base font-bold tracking-tight text-forest sm:text-lg">
                {formatKoboAsNaira(totalCollectedKobo)}
              </p>
              <p className="mt-0.5 text-[10px] text-forest/70">
                Net of refunds
              </p>
            </div>
          </div>

          {nextDueSale && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border px-3 py-2.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-charcoal">Next due</span>
                <DuePill
                  tone={nextDueInfo!.tone}
                  label={nextDueInfo!.label}
                />
              </div>
              <Link
                href={`/sales/${nextDueSale.id}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
              >
                {formatKoboAsNaira(nextDueSale.balance_kobo)} on{" "}
                {nextDueSale.description}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </section>

        {/* Zoho Books-style tabs */}
        <div className="flex rounded-xl bg-[#eef3f1] p-1 text-xs font-semibold">
          {(
            [
              { key: "sales" as const, label: `Sales (${sales.length})` },
              { key: "payments" as const, label: `Payments (${payments.length})` },
            ]
          ).map((item) => {
            const active = tab === item.key;
            return (
              <Link
                key={item.key}
                href={
                  item.key === "sales"
                    ? `/customers/${customer.id}`
                    : `/customers/${customer.id}?tab=payments`
                }
                aria-current={active ? "page" : undefined}
                className={`flex-1 rounded-lg px-3 py-2 text-center transition ${
                  active
                    ? "bg-white text-charcoal shadow-xs"
                    : "text-muted hover:text-charcoal"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        {tab === "sales" ? (
          <section className="space-y-2.5">
            {sales.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border bg-white p-5 text-center text-xs text-muted">
                No sales for this customer yet.
              </p>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-border bg-white">
                <div className="divide-y divide-border">
                  {sales.map((sale) => {
                    const due = getDueInfo(sale.due_date, today);
                    const paidPct =
                      Number(sale.total_kobo) > 0
                        ? Math.min(
                            100,
                            Math.round(
                              (Number(sale.paid_kobo) / Number(sale.total_kobo)) *
                                100
                            )
                          )
                        : 0;
                    return (
                      <Link
                        key={sale.id}
                        href={`/sales/${sale.id}`}
                        className="block px-3.5 py-3.5 transition hover:bg-[#f8fbf9]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate font-heading text-sm font-bold text-charcoal">
                              {sale.description}
                            </p>
                            <p className="mt-0.5 text-xs text-muted">
                              {formatCalendarDate(sale.sale_date, today)}
                              {sale.status_flag === "active" &&
                              sale.balance_kobo > 0 &&
                              sale.due_date
                                ? ` · ${due.label}`
                                : ""}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <StatusBadge status={sale.status} />
                            <p className="mt-1 font-heading text-sm font-bold text-charcoal">
                              {formatKoboAsNaira(sale.total_kobo)}
                            </p>
                            {sale.balance_kobo > 0 &&
                              sale.status_flag === "active" && (
                                <p className="text-[11px] font-semibold text-amber-700">
                                  {formatKoboAsNaira(sale.balance_kobo)} left
                                </p>
                              )}
                          </div>
                        </div>
                        {sale.status_flag === "active" && sale.balance_kobo > 0 && (
                          <div className="mt-2.5 flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#eef3f1]">
                              <div
                                className="h-full rounded-full bg-forest"
                                style={{ width: `${paidPct}%` }}
                              />
                            </div>
                            <span className="shrink-0 text-[10px] font-semibold text-muted">
                              {paidPct}% paid
                            </span>
                          </div>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        ) : (
          <section className="overflow-hidden rounded-2xl border border-border bg-white">
            {payments.length === 0 ? (
              <p className="p-5 text-center text-xs text-muted">
                No payments recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-border">
                {payments.map((payment) => {
                  const isRefund = payment.kind === "refund";
                  return (
                    <div
                      key={payment.id}
                      className="flex items-center gap-3 px-3.5 py-3"
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          payment.reversed
                            ? "bg-slate-100 text-slate-500"
                            : isRefund
                            ? "bg-rose-50 text-rose-700"
                            : "bg-mint-soft text-forest"
                        }`}
                      >
                        {isRefund ? (
                          <ArrowUpRight className="h-4 w-4" />
                        ) : (
                          <ArrowDownLeft className="h-4 w-4" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p
                          className={`text-sm font-semibold ${
                            payment.reversed
                              ? "text-muted line-through"
                              : isRefund
                              ? "text-rose-700"
                              : "text-charcoal"
                          }`}
                        >
                          {isRefund ? "-" : ""}
                          {formatKoboAsNaira(payment.amount_kobo)}
                        </p>
                        <p className="truncate text-xs text-muted">
                          {formatCalendarDate(payment.paid_on, today)} ·{" "}
                          {paymentMethodLabel(payment.method)}
                          {payment.note ? ` · ${payment.note}` : ""}
                          {payment.reversed ? " · Reversed" : ""}
                        </p>
                      </div>
                      <Link
                        href={`/sales/${payment.sale_id}`}
                        className="shrink-0 text-xs font-semibold text-forest hover:underline"
                      >
                        Open sale
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
