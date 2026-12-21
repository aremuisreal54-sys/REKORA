import Link from "next/link";
import { RekoraLogo } from "@/components/rekora-logo";

const COLUMNS = [
  {
    heading: "Product",
    links: [
      { href: "/", label: "Open the app" },
      { href: "#how-it-works", label: "How it works" },
      { href: "#features", label: "Features" },
      { href: "#pricing", label: "Pricing" },
    ],
  },
  {
    heading: "Support",
    links: [
      { href: "/help", label: "Help" },
      { href: "/privacy", label: "Privacy" },
      { href: "/sign-in", label: "Sign in" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-white">
      <div className="mx-auto max-w-6xl px-5 py-12">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]">
          <div className="sm:col-span-2 lg:col-span-1">
            <RekoraLogo href="/site" />
            <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted">
              A friendly business companion for online vendors in Nigeria. Record
              the sale, record the payment, always know the balance.
            </p>
            <p className="mt-4 inline-flex rounded-full bg-mint-soft px-3 py-1 text-xs font-semibold text-forest">
              Records money. Never touches it.
            </p>
          </div>

          {COLUMNS.map((column) => (
            <div key={column.heading}>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                {column.heading}
              </p>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-sm text-charcoal/85 transition hover:text-forest"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} REKORA. Made for Nigerian vendors.</p>
          <p>Prices in naira. Whole kobo, no rounding drift.</p>
        </div>
      </div>
    </footer>
  );
}
