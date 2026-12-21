import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  BellRing,
  ReceiptText,
} from "lucide-react";
import { AppShell } from "@/components/app-shell";
import {
  groupActivityByDay,
  type ActivityItem,
  type ActivityType,
} from "@/lib/activity";
import { getActivityFeed, getDashboardData } from "@/lib/data/repository";
import { getLagosTodayISO } from "@/lib/dates";
import { formatKoboAsNaira } from "@/lib/money";

export const dynamic = "force-dynamic";

type Filter = "all" | "payments" | "reminders" | "sales";

function parseFilter(raw: string | undefined): Filter {
  if (raw === "payments" || raw === "reminders" || raw === "sales") return raw;
  return "all";
}

function matchesFilter(item: ActivityItem, filter: Filter): boolean {
  if (filter === "all") return true;
  if (filter === "payments") return item.type === "payment" || item.type === "refund";
  if (filter === "reminders") return item.type === "overdue" || item.type === "due-soon";
  return item.type === "sale";
}

const TYPE_STYLES: Record<
  ActivityType,
  { icon: React.ComponentType<{ className?: string }>; wrap: string }
> = {
  payment: {
    icon: ArrowDownLeft,
    wrap: "bg-mint-soft text-forest",
  },
  refund: {
    icon: ArrowUpRight,
    wrap: "bg-rose-50 text-rose-700",
  },
  sale: {
    icon: ReceiptText,
    wrap: "bg-[#eef4f9] text-[#2c4a6e]",
  },
  overdue: {
    icon: AlertTriangle,
    wrap: "bg-rose-50 text-rose-700",
  },
  "due-soon": {
    icon: Bell,
    wrap: "bg-cream text-amber-700",
  },
};

function amountLabel(item: ActivityItem): { text: string; className: string } | null {
  if (item.type === "payment" && item.amountKobo !== undefined) {
    return {
      text: `+${formatKoboAsNaira(item.amountKobo)}`,
      className: "text-forest",
    };
  }
  if (item.type === "refund" && item.amountKobo !== undefined) {
    return {
      text: `-${formatKoboAsNaira(Math.abs(item.amountKobo))}`,
      className: "text-rose-700",
    };
  }
  if (item.type === "overdue" || item.type === "due-soon") {
    if (item.amountKobo === undefined) return null;
    return {
      text: formatKoboAsNaira(item.amountKobo),
      className: item.type === "overdue" ? "text-rose-700" : "text-amber-700",
    };
  }
  if (item.type === "sale" && item.amountKobo !== undefined) {
    return {
      text: formatKoboAsNaira(item.amountKobo),
      className: "text-charcoal",
    };
  }
  return null;
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const dashboard = await getDashboardData();
  if (dashboard.mode === "supabase" && !dashboard.authenticated) {
    redirect("/sign-in");
  }

  const params = await searchParams;
  const filter = parseFilter(params.filter);
  const today = getLagosTodayISO();
  const allItems = await getActivityFeed();
  const filtered = allItems.filter((item) => matchesFilter(item, filter));
  const groups = groupActivityByDay(filtered, today);

  const counts: Record<Filter, number> = {
    all: allItems.length,
    payments: allItems.filter((item) => matchesFilter(item, "payments")).length,
    reminders: allItems.filter((item) => matchesFilter(item, "reminders")).length,
    sales: allItems.filter((item) => matchesFilter(item, "sales")).length,
  };

  const FILTERS: Array<{ key: Filter; label: string }> = [
    { key: "all", label: "All" },
    { key: "payments", label: "Payments" },
    { key: "reminders", label: "Reminders" },
    { key: "sales", label: "Sales" },
  ];

  return (
    <AppShell
      businessName={dashboard.business?.name}
      isDemoMode={dashboard.mode === "demo"}
    >
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight text-charcoal">
              Notifications
            </h1>
            <p className="mt-1 text-sm text-muted">
              Payments, new sales and due-date reminders from the last 30 days.
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-mint-soft text-forest">
            <BellRing className="h-5 w-5" />
          </span>
        </div>

        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5">
          {FILTERS.map((tab) => {
            const active = filter === tab.key;
            return (
              <Link
                key={tab.key}
                href={tab.key === "all" ? "/notifications" : `/notifications?filter=${tab.key}`}
                aria-current={active ? "page" : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-forest text-white"
                    : "border border-border bg-white text-muted hover:text-charcoal"
                }`}
              >
                {tab.label}
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    active ? "bg-white/20 text-white" : "bg-[#f3f7f5] text-muted"
                  }`}
                >
                  {counts[tab.key]}
                </span>
              </Link>
            );
          })}
        </div>

        {groups.length === 0 ? (
          <div className="rounded-3xl border border-border bg-white p-8 text-center shadow-xs">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-mint-soft text-forest">
              <Bell className="h-6 w-6" />
            </span>
            <p className="mt-3 font-heading text-base font-bold text-charcoal">
              {filter === "all" ? "You're all caught up." : "Nothing here yet."}
            </p>
            <p className="mt-1 text-sm text-muted">
              {filter === "all"
                ? "Payments, sales and due reminders will show up here as you record them."
                : "Try another tab to see the rest of your activity."}
            </p>
            {filter !== "all" && (
              <Link
                href="/notifications"
                className="mt-4 inline-block rounded-xl bg-forest px-4 py-2.5 text-xs font-bold text-white"
              >
                Show all notifications
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            {groups.map((group) => (
              <section key={group.key} className="space-y-2">
                <h2 className="px-0.5 text-[11px] font-bold uppercase tracking-wider text-muted">
                  {group.label}
                </h2>
                <div className="overflow-hidden rounded-2xl border border-border bg-white">
                  <div className="divide-y divide-border">
                    {group.items.map((item) => {
                      const style = TYPE_STYLES[item.type];
                      const Icon = style.icon;
                      const amount = amountLabel(item);
                      return (
                        <Link
                          key={item.id}
                          href={item.href}
                          className="flex items-start gap-3 px-3.5 py-3.5 transition hover:bg-[#f8fbf9]"
                        >
                          <span
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${style.wrap}`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-charcoal">
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-xs leading-relaxed text-muted">
                              {item.body}
                            </p>
                          </div>
                          {amount && (
                            <span
                              className={`shrink-0 pt-0.5 font-heading text-sm font-bold tracking-tight ${amount.className}`}
                            >
                              {amount.text}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
