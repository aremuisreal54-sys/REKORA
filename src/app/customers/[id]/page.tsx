import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { StatusBadge } from "@/components/status-badge";
import { getCustomerDetail, getDashboardData } from "@/lib/data/repository";
import { formatCalendarDate } from "@/lib/dates";
import { formatKoboAsNaira } from "@/lib/money";

export const dynamic = "force-dynamic";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const dashboard = await getDashboardData();
  if (dashboard.mode === "supabase" && !dashboard.authenticated) {
    redirect("/sign-in");
  }

  const { id } = await params;
  const detail = await getCustomerDetail(id);
  if (!detail) {
    notFound();
  }

  const { customer, sales, payments } = detail;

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

        <section className="rounded-2xl border border-border bg-white p-5 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-heading text-xl font-bold text-charcoal">
                {customer.name}
              </h1>
              {customer.phone && (
                <p className="mt-0.5 text-sm text-muted">{customer.phone}</p>
              )}
            </div>
            <Link
              href={`/sales/new?customerId=${customer.id}`}
              className="inline-flex items-center gap-1 rounded-xl bg-forest px-3.5 py-2 text-xs font-bold text-white hover:bg-forest-dark"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New sale</span>
            </Link>
          </div>

          <div className="mt-4 rounded-xl bg-cream p-3.5">
            <p className="text-xs font-medium text-muted">Total still owed</p>
            <p className="mt-0.5 font-heading text-2xl font-bold text-charcoal">
              {customer.total_owed_kobo > 0
                ? formatKoboAsNaira(customer.total_owed_kobo)
                : "₦0 (All settled)"}
            </p>
          </div>
        </section>

        <section className="space-y-2.5">
          <h2 className="font-heading text-base font-bold text-charcoal">
            Sales ({sales.length})
          </h2>
          {sales.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-border bg-white p-5 text-xs text-muted">
              No sales for this customer yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {sales.map((sale) => (
                <Link
                  key={sale.id}
                  href={`/sales/${sale.id}`}
                  className="block rounded-2xl border border-border bg-white p-4 transition hover:border-forest/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-heading text-sm font-bold text-charcoal">
                        {sale.description}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {formatCalendarDate(sale.sale_date)}
                        {sale.due_date
                          ? ` · Due ${formatCalendarDate(sale.due_date)}`
                          : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <StatusBadge status={sale.status} />
                      <p className="mt-1 font-heading text-sm font-bold text-charcoal">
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

        <section className="space-y-2.5 rounded-2xl border border-border bg-white p-5">
          <h2 className="font-heading text-base font-bold text-charcoal">
            Payments ({payments.length})
          </h2>
          {payments.length === 0 ? (
            <p className="text-xs text-muted">No payments recorded yet.</p>
          ) : (
            <div className="divide-y divide-border">
              {payments.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between py-2.5 first:pt-0 last:pb-0"
                >
                  <div>
                    <p
                      className={`text-sm font-semibold ${
                        p.reversed ? "line-through text-muted" : "text-charcoal"
                      }`}
                    >
                      {formatKoboAsNaira(p.amount_kobo)}
                    </p>
                    <p className="text-xs capitalize text-muted">
                      {formatCalendarDate(p.paid_on)} · {p.method}
                      {p.reversed ? " · Reversed" : ""}
                    </p>
                  </div>
                  <Link
                    href={`/sales/${p.sale_id}`}
                    className="text-xs font-semibold text-forest hover:underline"
                  >
                    Open sale
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
