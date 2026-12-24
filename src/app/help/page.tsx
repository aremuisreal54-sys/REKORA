import Link from "next/link";
import { ArrowRight, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { AppLockSettings } from "@/components/app-lock";
import { AppShell } from "@/components/app-shell";
import { AssistantSettingsPanel } from "@/components/assistant-settings-panel";
import { BusinessNamePrompt } from "@/components/business-name-prompt";
import { signOutAction } from "@/app/actions";
import { getDashboardData, listPaymentEvidence } from "@/lib/data/repository";
import { getSupportConfig, isSupabaseConfigured } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default async function HelpPage() {
  const support = getSupportConfig();
  const supabaseConfigured = isSupabaseConfigured();
  const [dashboard, evidence] = await Promise.all([
    getDashboardData(),
    listPaymentEvidence(),
  ]);

  return (
    <AppShell
      businessName={dashboard.business?.name}
      isDemoMode={!supabaseConfigured}
    >
      <div className="space-y-5">
        <div>
          <h1 className="font-heading text-xl font-bold text-charcoal">
            Help &amp; Account
          </h1>
          <p className="mt-1 text-sm text-muted">
            Need a hand or spotted something off? Reach out anytime.
          </p>
        </div>

        {dashboard.authenticated && (
          <BusinessNamePrompt
            currentName={dashboard.business?.name ?? null}
            compact
          />
        )}

        <section className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <h2 className="font-heading text-base font-bold text-charcoal">
            Contact support
          </h2>
          <div className="space-y-2.5">
            {support.whatsapp && (
              <a
                href={`https://wa.me/${support.whatsapp.replace(/\D/g, "")}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-charcoal transition hover:bg-mint-soft"
              >
                <MessageCircle className="h-5 w-5 text-forest" />
                <span>Chat on WhatsApp</span>
              </a>
            )}
            <a
              href={`mailto:${support.email}`}
              className="flex items-center gap-3 rounded-xl border border-border px-4 py-3 text-sm font-semibold text-charcoal transition hover:bg-mint-soft"
            >
              <Mail className="h-5 w-5 text-forest" />
              <span>Email {support.email}</span>
            </a>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-forest" />
            <h2 className="font-heading text-base font-bold text-charcoal">
              How REKORA protects your records
            </h2>
          </div>
          <ul className="space-y-2 text-sm leading-relaxed text-muted">
            <li>
              <strong className="text-charcoal">Deposits are not debts:</strong>{" "}
              A part-paid sale shows as &ldquo;Owing&rdquo;, never &ldquo;Overdue&rdquo;, unless you set an agreed due date and that date passes.
            </li>
            <li>
              <strong className="text-charcoal">Safe corrections:</strong>{" "}
              Money records are never silently erased. Corrections and reversals stay in the sale&apos;s change history.
            </li>
            <li>
              <strong className="text-charcoal">No double saves:</strong>{" "}
              If your network blinks while saving, REKORA prevents the same sale or payment from being recorded twice.
            </li>
          </ul>
        </section>

        <AssistantSettingsPanel evidence={evidence} />

        <AppLockSettings />

        <section className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <h2 className="font-heading text-base font-bold text-charcoal">
            Your data &amp; privacy
          </h2>
          <p className="text-sm leading-relaxed text-muted">
            Only you can see your business&apos;s records. We keep routine
            backups so a confirmed sale is never lost, and we don&apos;t use
            your customers&apos; details for anything else.
          </p>
          <Link
            href="/privacy"
            className="inline-flex items-center gap-1 text-sm font-semibold text-forest hover:underline"
          >
            Read the privacy &amp; data note
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </section>

        <div className="flex items-center justify-between pt-1">
          <Link
            href="/"
            className="text-sm font-semibold text-forest hover:underline"
          >
            Back to Home
          </Link>

          <form action={signOutAction}>
            <button
              type="submit"
              className="rounded-xl border border-border bg-white px-4 py-2 text-xs font-semibold text-charcoal hover:bg-rose-50 hover:text-rose-800"
            >
              {supabaseConfigured ? "Sign out" : "Switch owner / Sign out"}
            </button>
          </form>
        </div>
      </div>
    </AppShell>
  );
}
