import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { CustomersListClient } from "@/components/customers-list-client";
import { getDashboardData, searchCustomers } from "@/lib/data/repository";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const dashboard = await getDashboardData();
  if (dashboard.mode === "supabase" && !dashboard.authenticated) {
    redirect("/sign-in");
  }

  const customers = await searchCustomers("", 50);

  return (
    <AppShell
      businessName={dashboard.business?.name}
      isDemoMode={dashboard.mode === "demo"}
    >
      <div className="space-y-4">
        <div>
          <h1 className="font-heading text-xl font-bold text-charcoal">
            Customers
          </h1>
          <p className="mt-1 text-sm text-muted">
            Tap any customer to see everything they bought and paid.
          </p>
        </div>

        <CustomersListClient initialCustomers={customers} />
      </div>
    </AppShell>
  );
}
