import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { RekoraLogo } from "@/components/rekora-logo";
import { getSupportConfig } from "@/lib/supabase/config";

export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  const support = getSupportConfig();

  return (
    <div className="min-h-screen bg-[#f8fbf9] px-4 py-10">
      <div className="mx-auto w-full max-w-xl space-y-5">
        <div className="flex justify-center">
          <RekoraLogo />
        </div>

        <div className="rounded-2xl border border-border bg-white p-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-forest" />
            <h1 className="font-heading text-xl font-bold text-charcoal">
              Privacy &amp; your data
            </h1>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            REKORA records money you have already received or are still owed.
            We keep that record small and private. This note explains what we
            hold and why, in plain English.
          </p>
        </div>

        <section className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <h2 className="font-heading text-base font-bold text-charcoal">
            What we store
          </h2>
          <ul className="list-inside list-disc space-y-1.5 text-sm leading-relaxed text-muted">
            <li>Your sign-in details (phone number or email) and business name.</li>
            <li>
              Customer names and, if you add them, phone numbers. These are
              personal details, so add only what you need.
            </li>
            <li>
              Sales, payments, notes and the history of corrections. Amounts are
              stored as whole kobo so they never round wrongly.
            </li>
          </ul>
          <p className="text-sm leading-relaxed text-muted">
            We do not collect bank details, card numbers or ID numbers.
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <h2 className="font-heading text-base font-bold text-charcoal">
            Who can see it
          </h2>
          <p className="text-sm leading-relaxed text-muted">
            Only you. The database enforces that your business can read and
            change only its own records — not just the screens. We do not sell
            your data or use your customers&apos; details to contact them.
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <h2 className="font-heading text-base font-bold text-charcoal">
            How long we keep it
          </h2>
          <p className="text-sm leading-relaxed text-muted">
            Your records stay while your account is active so you can look back
            at a customer&apos;s history. Money records are corrected rather than
            erased, so the history remains truthful. If you want your account
            and records removed, contact us and we will arrange it.
          </p>
          <p className="text-sm leading-relaxed text-muted">
            Routine backups exist only to recover from a failure. They follow
            the same privacy rules and are deleted on the same schedule as the
            records they contain.
          </p>
        </section>

        <section className="space-y-3 rounded-2xl border border-border bg-white p-5">
          <h2 className="font-heading text-base font-bold text-charcoal">
            Keeping it safe
          </h2>
          <p className="text-sm leading-relaxed text-muted">
            All traffic uses HTTPS, and no secret database key is kept in your
            browser. You can turn on an app lock on the Help page so a borrowed
            phone cannot open your records. The app lock is a screen-lock
            deterrent, not encryption.
          </p>
        </section>

        <section className="space-y-2 rounded-2xl border border-border bg-white p-5">
          <h2 className="font-heading text-base font-bold text-charcoal">
            Questions or requests
          </h2>
          <a
            href={`mailto:${support.email}`}
            className="inline-block text-sm font-semibold text-forest hover:underline"
          >
            {support.email}
          </a>
          <p className="text-[11px] leading-relaxed text-muted">
            This note describes the pilot. Data-protection requirements for
            launch still need review by a qualified person.
          </p>
        </section>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-forest hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to REKORA
        </Link>
      </div>
    </div>
  );
}
