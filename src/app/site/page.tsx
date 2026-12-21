import Link from "next/link";
import {
  ArrowRight,
  Banknote,
  Check,
  ChevronDown,
  Clock,
  Lock,
  MessageCircle,
  Pencil,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { PhoneMockup } from "@/components/site/phone-mockup";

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

const CHAOS = [
  {
    icon: MessageCircle,
    title: "A screenshot in the chat",
    body: "The order is somewhere between forty messages and a voice note.",
  },
  {
    icon: Banknote,
    title: "A bank alert you can’t match",
    body: "Money arrived. But which customer, and which order?",
  },
  {
    icon: Clock,
    title: "A balance you’re guessing at",
    body: "Half-paid, part-paid, fully paid. Nobody is sure.",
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
    title: "A few taps, not a form",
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
    body: "Sign in with your phone number, then lock the app with a PIN when you hand your phone over.",
  },
];

const NEVER = [
  "Hold, move or lend your money.",
  "Ask for your bank or card details.",
  "Show your records to anyone else.",
];

const FAQ = [
  {
    question: "Do I need to connect my bank?",
    answer:
      "No. You record each payment yourself — cash or transfer — and REKORA keeps the balance. It never touches your money.",
  },
  {
    question: "What happens if my data connection drops?",
    answer:
      "You are told clearly whether the sale saved. Retrying never saves the same sale twice, so nothing is lost or doubled.",
  },
  {
    question: "Can I fix a mistake?",
    answer:
      "Yes. Open the sale or the payment, choose Correct, and change it. The correction is kept in the history instead of being quietly erased.",
  },
  {
    question: "Is my business private?",
    answer:
      "Your records belong to your business and only you can open them. You can also add a 4–6 digit app lock so a borrowed phone cannot get in.",
  },
  {
    question: "Does it work on my phone?",
    answer:
      "It is a mobile-first web app. Any phone with a browser can use it — there is nothing to download from an app store.",
  },
  {
    question: "What does it cost?",
    answer:
      "Nothing during the pilot. When paid plans arrive you will hear first, and nothing is charged without you agreeing.",
  },
];

const PILOT_LIMITS = [
  "Up to 150 customers",
  "Up to 500 sales a month",
  "Every feature, no tiers",
  "Works on any phone with a browser",
  "No card details, ever",
];

export default function MarketingSitePage() {
  return (
    <>
      {/* ---------------------------------------------------------------- hero */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-40 -top-52 h-[36rem] w-[36rem] rounded-full bg-mint/45 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-40 top-40 h-80 w-80 rounded-full bg-cream/80 blur-3xl"
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-16 sm:pt-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10 lg:pb-28">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-white px-3.5 py-1.5 text-xs font-semibold text-forest shadow-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-forest" />
              Built for online vendors in Nigeria
            </p>

            <h1 className="mt-5 font-heading text-4xl font-bold leading-[1.08] tracking-tight text-charcoal sm:text-5xl lg:text-6xl">
              Your business,
              <br />
              <span className="text-forest">in good hands.</span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
              Record every sale and payment in a few taps, so you always know who
              still owes you and how much. No notebook. No scrolling through
              chats. No guessing.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-xl bg-forest px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-forest-dark active:scale-[0.99]"
              >
                Try the live preview
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex items-center gap-2 rounded-xl border border-border bg-white px-5 py-3.5 text-sm font-semibold text-charcoal transition hover:bg-mint-soft"
              >
                See how it works
              </a>
            </div>

            <p className="mt-4 text-xs font-medium text-muted">
              Free during the pilot · No card · No bank connection
            </p>
          </div>

          <PhoneMockup />
        </div>
      </section>

      {/* --------------------------------------------------------- trust strip */}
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

      {/* ------------------------------------------------------------- problem */}
      <section className="bg-cream/50">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:py-24">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-forest">
              The problem
            </p>
            <h2 className="mt-3 font-heading text-3xl font-bold leading-tight tracking-tight text-charcoal sm:text-4xl">
              Selling is the easy part.
              <br />
              Remembering who paid is not.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted">
              A sale goes out on Instagram. The payment lands as a bank alert.
              The balance lives in a WhatsApp chat — and in your head. By Friday
              you are scrolling to answer one question: who still owes me?
            </p>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {CHAOS.map(({ icon: Icon, title, body }) => (
              <div
                key={title}
                className="rounded-2xl border border-border bg-white p-5 shadow-xs"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cream">
                  <Icon className="h-5 w-5 text-charcoal/70" />
                </span>
                <p className="mt-4 text-sm font-bold text-charcoal">{title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{body}</p>
              </div>
            ))}
          </div>

          <p className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-forest">
            <ArrowRight className="h-4 w-4" />
            REKORA replaces all of it with one clear answer.
          </p>
        </div>
      </section>

      {/* -------------------------------------------------------- core moment */}
      <section className="bg-forest">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-20 sm:py-24 lg:grid-cols-[1.05fr_0.95fr]">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-mint">
              The moment it is built for
            </p>
            <h2 className="mt-3 font-heading text-2xl font-bold leading-snug tracking-tight text-white sm:text-3xl">
              “I sold three shirts for ₦45,000. The customer paid ₦30,000 by
              transfer and owes me ₦15,000.”
            </h2>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-mint/90">
              Type it once, the way you would say it. REKORA keeps the total, the
              payment and the balance together — and updates every total the
              moment you add a payment.
            </p>

            <ul className="mt-7 space-y-3">
              {[
                "Nothing is saved until you confirm.",
                "“45k” and “45,000” both work.",
                "Paid in full? The sale simply says Paid.",
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5 text-sm text-white/90">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-mint/20">
                    <Check className="h-3 w-3 stroke-[3] text-mint" />
                  </span>
                  {line}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm sm:p-5">
            <div className="rounded-2xl bg-white p-5 shadow-lg">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Sale recorded
                  </p>
                  <p className="mt-1 font-heading text-lg font-bold text-charcoal">
                    Ada Obi
                  </p>
                  <p className="text-sm text-muted">3 shirts · Today</p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-mint-soft">
                  <Check className="h-4 w-4 stroke-[3] text-forest" />
                </span>
              </div>

              <dl className="mt-5 space-y-2.5 border-t border-border pt-4">
                <div className="flex items-baseline justify-between">
                  <dt className="text-sm text-muted">Total</dt>
                  <dd className="text-sm font-semibold text-charcoal">₦45,000</dd>
                </div>
                <div className="flex items-baseline justify-between">
                  <dt className="text-sm text-muted">Paid so far</dt>
                  <dd className="text-sm font-semibold text-charcoal">₦30,000</dd>
                </div>
                <div className="flex items-baseline justify-between rounded-xl bg-mint-soft px-3 py-2.5">
                  <dt className="text-sm font-semibold text-forest">
                    Still to pay
                  </dt>
                  <dd className="font-heading text-lg font-bold text-forest">
                    ₦15,000
                  </dd>
                </div>
              </dl>

              <div className="mt-4">
                <div className="h-2 overflow-hidden rounded-full bg-border">
                  <div className="h-full w-2/3 rounded-full bg-forest" />
                </div>
                <p className="mt-2 text-xs font-medium text-muted">
                  ₦30,000 of ₦45,000 paid
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- how it works */}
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

      {/* ------------------------------------------------------------ features */}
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

          <div className="mt-8 flex flex-col gap-3 rounded-2xl bg-mint-soft p-5 sm:flex-row sm:items-center">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white">
              <WifiOff className="h-5 w-5 text-forest" />
            </span>
            <p className="text-sm leading-relaxed text-charcoal">
              <span className="font-bold">Made for a cheap Android phone on slow data.</span>{" "}
              If a save fails you are told clearly, and a retry never saves the same
              sale twice.
            </p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- honesty */}
      <section className="mx-auto max-w-6xl px-5 py-20 sm:py-24">
        <div className="grid gap-10 lg:grid-cols-[1fr_0.85fr] lg:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-forest">
              What it will not do
            </p>
            <h2 className="mt-3 font-heading text-3xl font-bold leading-tight tracking-tight text-charcoal sm:text-4xl">
              REKORA records money.
              <br />
              It never touches it.
            </h2>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">
              Keeping to one job is how the record stays trustworthy. So there are
              things REKORA will never do:
            </p>

            <ul className="mt-6 space-y-3">
              {NEVER.map((line) => (
                <li key={line} className="flex items-start gap-3 text-sm text-charcoal">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cream">
                    <X className="h-3 w-3 stroke-[3] text-charcoal/70" />
                  </span>
                  {line}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-border bg-white p-6 shadow-xs">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-mint-soft">
              <ShieldCheck className="h-5 w-5 text-forest" />
            </span>
            <p className="mt-4 font-heading text-lg font-bold text-charcoal">
              Not in version one
            </p>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              No inventory, expenses, payroll or tax. No staff accounts. No
              messaging your customers. Those arrive only if real vendors ask for
              them.
            </p>
            <p className="mt-4 border-t border-border pt-4 text-sm leading-relaxed text-muted">
              What you get instead is one small thing done very well — the same way
              sending money on your bank app feels effortless.
            </p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- pricing */}
      <section id="pricing" className="scroll-mt-24 border-y border-border bg-cream/50">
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
                The only limits are there to keep the pilot affordable. Need more
                room? Ask support and we will raise it.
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
                {PILOT_LIMITS.map((limit) => (
                  <li key={limit} className="flex items-start gap-2.5 text-sm text-charcoal">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 stroke-[3] text-forest" />
                    {limit}
                  </li>
                ))}
              </ul>

              <Link
                href="/"
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-forest px-4 py-3 text-sm font-bold text-white transition hover:bg-forest-dark"
              >
                Start recording
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- questions */}
      <section id="questions" className="scroll-mt-24">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:py-24">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-forest">
                Questions
              </p>
              <h2 className="mt-3 font-heading text-3xl font-bold leading-tight tracking-tight text-charcoal sm:text-4xl">
                The things vendors ask first.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-muted">
                Still unsure about something? Help is one tap away inside the app.
              </p>
            </div>

            <div className="divide-y divide-border rounded-2xl border border-border bg-white">
              {FAQ.map((item) => (
                <details key={item.question} className="group px-5 py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-charcoal [&::-webkit-details-marker]:hidden">
                    {item.question}
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted transition group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-muted">
                    {item.answer}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ final CTA */}
      <section className="px-5 pb-20">
        <div className="mx-auto max-w-6xl overflow-hidden rounded-3xl bg-forest px-6 py-14 text-center sm:px-10">
          <h2 className="mx-auto max-w-2xl font-heading text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
            Stop keeping balances in your head.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-mint/90">
            Record your next sale in a few taps and see who owes you at a glance.
            It takes less time than finding the old chat.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3.5 text-sm font-bold text-forest shadow-sm transition hover:bg-mint-soft"
            >
              Open the app
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/sign-in"
              className="inline-flex items-center gap-2 rounded-xl border border-white/25 px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-forest-dark/60"
            >
              Sign in
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
