import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { RecordSaleForm } from "@/components/record-sale-form";
import {
  getCustomerDetail,
  getDashboardData,
  getRecentItemSuggestions,
  searchCustomers,
} from "@/lib/data/repository";

export const dynamic = "force-dynamic";

export default async function RecordSalePage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string }>;
}) {
  const dashboard = await getDashboardData();
  if (dashboard.mode === "supabase" && !dashboard.authenticated) {
    redirect("/sign-in");
  }

  const params = await searchParams;
  const [customers, itemSuggestions, preselected] = await Promise.all([
    searchCustomers("", 8),
    getRecentItemSuggestions(6),
    params.customerId ? getCustomerDetail(params.customerId) : Promise.resolve(null),
  ]);

  return (
    <AppShell
      businessName={dashboard.business?.name}
      isDemoMode={dashboard.mode === "demo"}
    >
      <div className="space-y-4">
        <div>
          <h1 className="font-heading text-xl font-bold text-charcoal">
            Record a sale
          </h1>
          <p className="mt-1 text-sm text-muted">
            Log what you sold and any payment received so far.
          </p>
        </div>

        <RecordSaleForm
          initialCustomers={customers}
          itemSuggestions={itemSuggestions}
          preselectedCustomer={preselected?.customer ?? null}
        />
      </div>
    </AppShell>
  );
}
