import Link from "next/link";
import {
  ArrowRight,
  Banknote,
  Check,
  Clock,
  Lock,
  Pencil,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { RekoraLogo } from "@/components/rekora-logo";
import { SignInForm } from "@/components/sign-in-form";
import { getSupabaseAuthSettings } from "@/lib/supabase/auth-settings";

const HERO_POINTS = [
  "Record a sale in a few taps",
  "Know exactly who still owes you",
  "Cash or transfer — no bank connection",
];

const TRUST_POINTS = [
  {
    icon: Sparkles,
    title: "One job, done well",
    body: "Record sales, payments and balances. Nothing else to learn.",
  },
  {
    icon: Zap,
    title: "A few taps, not a form",
    body: "People and items you used before are suggested as you type.",
  },
  {
    icon: Banknote,
    title: "Naira, to the kobo",
    body: "₦45,000 stays ₦45,000. No rounding drift, no decimals.",
  },
  {
    icon: ShieldCheck,
    title: "Private to your business",
    body: "Only you can open your customers and your records.",
  },
];

const STEPS = [
  {
    number: "01",
    title: "Record the sale",
    body: "Pick the customer, type what you sold and the total. “45k” becomes ₦45,000, and today’s date is already there.",
    chips: ["Ada Obi", "3 shirts", "45k"],
  },
  {
    number: "02",
    title: "Add what they paid",
    body: "Cash or transfer, full or part. You see the balance before you confirm — nothing is saved until you say so.",
    chips: ["₦30,000", "Transfer", "₦15,000 left"],
  },
  {
    number: "03",
    title: "See who owes you",
    body: "The Owing list puts every unpaid balance in one place, with due dates. Open a sale, add a payment, watch it settle.",
    chips: ["Owing (2)", "Due Friday"],
  },
];

const FEATURES = [
  {
    icon: Zap,
    title: "Fast repeat sales",
    body: "Repeat customers and past items appear as you type, so a familiar sale takes seconds.",
  },
  {
    icon: Wallet,
    title: "Balances that do the maths",
    body: "Total, paid so far and what is left on every sale. A settled sale simply says Paid.",
  },
  {
    icon: Users,
    title: "Every customer’s story",
    body: "Open a customer and see every sale, every payment and the total still owed.",
  },
  {
    icon: Clock,
    title: "One Owing list",
    body: "Everyone with a balance on a single screen, with the due date where you set one.",
  },
  {
    icon: Pencil,
    title: "Mistakes fixed, not erased",
    body: "Correct an amount or a detail. The change is written into the history, so the record stays honest.",
  },
  {
    icon: Lock,
    title: "Private by default",
    body: "Lock the app with a PIN when you hand your phone over. Your records stay yours.",
  },
];

export async function FrontPage() {
  const authSettings = await getSupabaseAuthSettings();

  return (
    <div className="min-h-screen bg-[#f8fbf9]">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-[#f8fbf9]/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
          <RekoraLogo href="/" />

          <nav aria-label="Main" className="hidden items-center gap-7 md:flex">
            <a
              href="#how-it-works"
              className="text-sm font-medium text-muted transition hover:text-charcoal"
            >
              How it works
            </a>
            <a
              href="#features"
              className="text-sm font-medium text-muted transition hover:text-charcoal"
            >
              Features
            </a>
            <a
              href="#pricing"
              className="text-sm font-medium text-muted transition hover:text-charcoal"
            >
              Pricing
            </a>
            <Link
              href="/help"
              className="text-sm font-medium text-muted transition hover:text-charcoal"
            >
              Help
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/sign-in"
              className="hidden rounded-full px-4 py-2 text-sm font-semibold text-charcoal transition hover:bg-mint-soft sm:inline-flex"
            >
              Sign in
            </Link>
            <Link
              href="/sign-in?mode=create"
              className="inline-flex items-center gap-1.5 rounded-full bg-forest px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-forest-dark"
            >
              Create account
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* hero + inline auth */}
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-40 -top-52 h-[36rem] w-[36rem] rounded-full bg-mint/45 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -left-40 top-40 h-80 w-80 rounded-full bg-cream/80 blur-3xl"
          />

          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-10 sm:pt-14 lg:grid-cols-[1.02fr_0.98fr] lg:gap-10 lg:pb-24">
            <div>
              <p className="inline-flex items-center gap-2 rounded-full border border-border bg-white px-3.5 py-1.5 text-xs font-semibold text-forest shadow-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-forest" />
                Built for online vendors in Nigeria
              </p>

              <h1 className="mt-5 font-heading text-4xl font-bold leading-[1.08] tracking-tight text-charcoal sm:text-5xl lg:text-[3.4rem]">
                Your business,
                <br />
                <span className="text-forest">in good hands.</span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                Record every sale and payment in a few taps, so you always know who
                still owes you and how much. No notebook. No scrolling through
                chats. No guessing.
              </p>

              <ul className="mt-6 space-y-2.5">
                {HERO_POINTS.map((point) => (
                  <li
                    key={point}
                    className="flex items-start gap-2.5 text-sm text-charcoal"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mint-soft">
                      <Check className="h-3 w-3 stroke-[3] text-forest" />
                    </span>
                    {point}
                  </li>
                ))}
              </ul>

              <p className="mt-6 text-xs font-medium text-muted">
                Free during the pilot · No card · No bank connection
              </p>
            </div>

            <div id="get-started" className="scroll-mt-24">
              <div className="rounded-3xl border border-border bg-[#f8fbf9]/80 p-3 shadow-[0_24px_60px_-32px_rgba(17,82,63,0.35)] sm:p-4">
                <SignInForm
                  supabaseConfigured
                  defaultMode="sign-in"
                  googleEnabled={authSettings.googleEnabled}
                />
              </div>
              <p className="mt-3 text-center text-[11px] leading-relaxed text-muted">
                Use a Nigerian phone number (+234) or your Google email. Works on
                any phone with a browser.
              </p>
            </div>
          </div>
        </section>

        {/* trust strip */}
        <section className="border-y border-border bg-white">
          <div className="mx-auto grid max-w-6xl gap-6 px-5 py-10 sm:grid-cols-2 lg:grid-cols-4">
            {TRUST_POINTS.map(({ icon: Icon, title, body }) => (
              <div key={title} className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-mint-soft">
                  <Icon className="h-4.5 w-4.5 text-forest" />
                </span>
                <div>
                  <p className="text-sm font-bold text-charcoal">{title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* how it works */}
        <section id="how-it-works" className="scroll-mt-24">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:py-24">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-forest">
                How it works
              </p>
              <h2 className="mt-3 font-heading text-3xl font-bold leading-tight tracking-tight text-charcoal sm:text-4xl">
                Three steps. Then it is done.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-muted">
                The same three things every vendor does already — just recorded once,
                properly, so the answer is always there.
              </p>
            </div>

            <ol className="mt-12 grid gap-6 md:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.number} className="relative">
                  <div className="flex h-full flex-col rounded-2xl border border-border bg-white p-6 shadow-xs">
                    <span className="font-heading text-sm font-bold text-forest">
                      {step.number}
                    </span>
                    <h3 className="mt-3 font-heading text-lg font-bold text-charcoal">
                      {step.title}
                    </h3>
                    <p className="mt-2 flex-1 text-sm leading-relaxed text-muted">
                      {step.body}
                    </p>
                    <div className="mt-5 flex flex-wrap gap-1.5">
                      {step.chips.map((chip) => (
                        <span
                          key={chip}
                          className="rounded-full bg-mint-soft px-2.5 py-1 text-[11px] font-semibold text-forest"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  </div>
                  {index < STEPS.length - 1 && (
                    <ArrowRight
                      aria-hidden="true"
                      className="absolute -right-4 top-1/2 hidden h-5 w-5 -translate-y-1/2 text-border md:block"
                    />
                  )}
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* features */}
        <section id="features" className="scroll-mt-24 border-y border-border bg-white">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:py-24">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-forest">
                What you get
              </p>
              <h2 className="mt-3 font-heading text-3xl font-bold leading-tight tracking-tight text-charcoal sm:text-4xl">
                Everything you need to keep the books straight.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-muted">
                Version one is deliberately small. Every feature here exists to answer
                one question: who owes me, and how much?
              </p>
            </div>

            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <div
                  key={title}
                  className="rounded-2xl border border-border bg-[#f8fbf9] p-6 transition hover:border-forest/25 hover:shadow-sm"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white shadow-xs">
                    <Icon className="h-5 w-5 text-forest" />
                  </span>
                  <h3 className="mt-4 font-heading text-base font-bold text-charcoal">
                    {title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* pricing */}
        <section id="pricing" className="scroll-mt-24">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:py-24">
            <div className="grid gap-10 lg:grid-cols-[1fr_0.9fr] lg:items-center">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-forest">
                  Pricing
                </p>
                <h2 className="mt-3 font-heading text-3xl font-bold leading-tight tracking-tight text-charcoal sm:text-4xl">
                  Free while we are in the pilot.
                </h2>
                <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">
                  We are working with a small group of real vendors to learn what is
                  worth paying for. While we do, you get every feature — and nothing
                  is ever charged without you agreeing first.
                </p>
                <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted">
                  Create an account with your Nigerian phone number or Google email in
                  under a minute. No card details, ever.
                </p>
              </div>

              <div className="rounded-3xl border border-forest/15 bg-white p-7 shadow-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-forest">
                      Pilot plan
                    </p>
                    <p className="mt-2 font-heading text-4xl font-bold tracking-tight text-charcoal">
                      ₦0
                      <span className="ml-1 text-sm font-medium text-muted">
                        / pilot
                      </span>
                    </p>
                  </div>
                  <span className="rounded-full bg-mint-soft px-2.5 py-1 text-[11px] font-bold text-forest">
                    No card
                  </span>
                </div>

                <ul className="mt-6 space-y-3 border-t border-border pt-5">
                  {[
                    "Up to 150 customers",
                    "Up to 500 sales a month",
                    "Every feature, no tiers",
                    "Works on any phone with a browser",
                  ].map((limit) => (
                    <li
                      key={limit}
                      className="flex items-start gap-2.5 text-sm text-charcoal"
                    >
                      <Check className="mt-0.5 h-4 w-4 shrink-0 stroke-[3] text-forest" />
                      {limit}
                    </li>
                  ))}
                </ul>

                <a
                  href="#get-started"
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark"
                >
                  Create your free account
                  <ArrowRight className="h-4 w-4" />
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-sm">
            <RekoraLogo href="/" />
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Simple records for online vendors in Nigeria — who owes you, how much,
              and when it was paid.
            </p>
          </div>

          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <a
              href="#how-it-works"
              className="font-medium text-muted transition hover:text-charcoal"
            >
              How it works
            </a>
            <a
              href="#features"
              className="font-medium text-muted transition hover:text-charcoal"
            >
              Features
            </a>
            <a
              href="#pricing"
              className="font-medium text-muted transition hover:text-charcoal"
            >
              Pricing
            </a>
            <Link
              href="/help"
              className="font-medium text-muted transition hover:text-charcoal"
            >
              Help
            </Link>
            <Link
              href="/privacy"
              className="font-medium text-muted transition hover:text-charcoal"
            >
              Privacy
            </Link>
          </nav>
        </div>
        <div className="border-t border-border">
          <p className="mx-auto max-w-6xl px-5 py-4 text-xs text-muted">
            © {new Date().getFullYear()} REKORA. Built for Nigerian vendors.
          </p>
        </div>
      </footer>
    </div>
  );
}
