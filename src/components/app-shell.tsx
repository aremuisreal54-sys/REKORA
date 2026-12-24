"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Clock,
  HelpCircle,
  Home,
  Mic,
  Plus,
  Users,
} from "lucide-react";
import { useAssistant } from "./assistant-provider";
import { AppLockGate } from "./app-lock";
import { NetworkStatusBanner } from "./network-status-banner";
import { RecordSaleButton } from "./record-sale-button";
import { RekoraLogo } from "./rekora-logo";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  modal?: boolean;
  center?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/owing", label: "Owing", icon: Clock },
  { href: "/sales/new", label: "Record", icon: Plus, modal: true, center: true },
  { href: "/customers", label: "Customers", icon: Users },
  { href: "/summary", label: "Summary", icon: BarChart3 },
];

export function AppShell({
  children,
  businessName,
  isDemoMode = false,
}: {
  children: React.ReactNode;
  businessName?: string | null;
  isDemoMode?: boolean;
}) {
  const pathname = usePathname();
  const { openVoiceAssistant } = useAssistant();

  return (
    <AppLockGate>
      <div className="min-h-screen bg-[#f8fbf9] pb-28">
        <header className="sticky top-0 z-20 border-b border-border bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <RekoraLogo />
              {businessName && (
                <span className="hidden truncate rounded-full bg-cream px-2.5 py-0.5 text-xs font-medium text-charcoal sm:inline-block">
                  {businessName}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openVoiceAssistant}
                aria-label="Open voice assistant"
                title="Voice assistant"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-forest transition hover:bg-mint-soft"
              >
                <Mic className="h-4 w-4" />
              </button>
              {isDemoMode && (
                <span className="hidden rounded-full bg-mint-soft px-2.5 py-1 text-[11px] font-semibold text-forest sm:inline-block">
                  Local preview
                </span>
              )}
              <Link
                href="/notifications"
                aria-label="Notifications"
                className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition ${
                  pathname.startsWith("/notifications")
                    ? "border-forest/40 bg-mint-soft text-forest"
                    : "border-border text-charcoal hover:bg-mint-soft"
                }`}
              >
                <Bell className="h-4 w-4" />
              </Link>
              <Link
                href="/help"
                aria-label="Help"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border px-2.5 text-xs font-semibold text-charcoal transition hover:bg-mint-soft"
              >
                <HelpCircle className="h-4 w-4 text-forest" />
                <span className="hidden sm:inline">Help</span>
              </Link>
            </div>
          </div>
          <NetworkStatusBanner />
        </header>

        <main className="mx-auto max-w-xl px-4 py-5">{children}</main>

        <nav
          aria-label="Primary navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
        >
          <div className="mx-auto grid max-w-xl grid-cols-5 items-end">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.center
                ? false
                : item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

              if (item.center) {
                return (
                  <RecordSaleButton
                    key={item.href}
                    className="group relative flex flex-col items-center justify-end gap-0.5 pb-2 text-[11px] font-semibold text-forest"
                  >
                    <span className="-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-forest text-white shadow-lg shadow-forest/25 ring-4 ring-white transition group-active:scale-95 group-hover:bg-forest-dark">
                      <Icon className="h-5 w-5 stroke-[2.5]" />
                    </span>
                    <span>Record</span>
                  </RecordSaleButton>
                );
              }

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] transition ${
                    active
                      ? "font-bold text-forest"
                      : "font-medium text-muted hover:text-charcoal"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </AppLockGate>
  );
}
