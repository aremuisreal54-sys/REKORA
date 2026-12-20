"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Clock,
  HelpCircle,
  Home,
  PlusCircle,
  Users,
} from "lucide-react";
import { AppLockGate } from "./app-lock";
import { NetworkStatusBanner } from "./network-status-banner";
import { RecordSaleButton } from "./record-sale-button";
import { RekoraLogo } from "./rekora-logo";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home, modal: false },
  { href: "/sales/new", label: "Record", icon: PlusCircle, modal: true },
  { href: "/owing", label: "Owing", icon: Clock, modal: false },
  { href: "/customers", label: "Customers", icon: Users, modal: false },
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

  return (
    <AppLockGate>
      <div className="min-h-screen bg-[#f8fbf9] pb-24">
      <header className="sticky top-0 z-20 border-b border-border bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <RekoraLogo />
            {businessName && (
              <span className="hidden rounded-full bg-cream px-2.5 py-0.5 text-xs font-medium text-charcoal sm:inline-block">
                {businessName}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isDemoMode && (
              <span className="rounded-full bg-mint-soft px-2.5 py-1 text-[11px] font-semibold text-forest">
                Local preview
              </span>
            )}
            <Link
              href="/help"
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-charcoal transition hover:bg-mint-soft"
            >
              <HelpCircle className="h-4 w-4 text-forest" />
              <span>Help</span>
            </Link>
          </div>
        </div>
        <NetworkStatusBanner />
      </header>

      <main className="mx-auto max-w-xl px-4 py-5">{children}</main>

      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-white/95 backdrop-blur"
      >
        <div className="mx-auto grid max-w-xl grid-cols-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            const navClass = `flex flex-col items-center justify-center gap-1 py-2.5 text-xs font-medium transition ${
              active
                ? "text-forest font-semibold"
                : "text-muted hover:text-charcoal"
            }`;
            const navContent = (
              <>
                <Icon
                  className={`h-5 w-5 ${
                    item.href === "/sales/new" && !active ? "text-forest" : ""
                  }`}
                />
                <span>{item.label}</span>
              </>
            );

            return item.modal ? (
              <RecordSaleButton key={item.href} className={navClass}>
                {navContent}
              </RecordSaleButton>
            ) : (
              <Link key={item.href} href={item.href} className={navClass}>
                {navContent}
              </Link>
            );
          })}
        </div>
      </nav>
      </div>
    </AppLockGate>
  );
}
