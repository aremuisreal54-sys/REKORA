# REKORA

**Your business, in good hands.**

A mobile-first web app for online vendors in Nigeria to record every sale and payment in a few taps, see automatic balances, browse customer history, and track who still owes them.

## Quick start (local preview)

REKORA runs out of the box with a local file-backed preview store (`.rekora-demo-db.json`, pre-seeded with sample orders) when Supabase environment variables are not set:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Connecting Supabase & Nigerian SMS OTP (T1 & T2)

1. Create a Supabase project and run [supabase/migrations/0001_initial_schema.sql](supabase/migrations/0001_initial_schema.sql) in the SQL Editor.
2. Copy `.env.example` to `.env.local` and set:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. For Nigerian phone-code sign-in (`T2`), set up Supabase **Authentication -> Hooks -> Send SMS** pointing to `https://<your-domain>/api/auth/sms-hook`, then configure in `.env.local`:
   - `SUPABASE_AUTH_HOOK_SECRET`
   - `SMS_PROVIDER=termii` (recommended for Nigeria) + `TERMII_API_KEY` (or `SMS_PROVIDER=africastalking` + `AFRICASTALKING_API_KEY` & `AFRICASTALKING_USERNAME`)
4. Email OTP fallback works out of the box through Supabase Auth and `/auth/callback`.
5. Check readiness anytime at `GET /api/health`.

## Recording a sale (quick sheet)

Tapping **Record a sale** on Home or **Record** in the bottom navigation opens
a sheet in place — no page change. It keeps your current screen behind it,
suggests people and items you used before, understands `45k`, shows the balance
before you confirm, and refreshes the totals behind the sheet the moment a sale
is saved. Close it with the X, the backdrop, or the Escape key. The
`/sales/new` page still works as a direct-link fallback.

## App lock, error reporting and privacy

- **App lock:** turn it on under Help. A 4–6 digit PIN locks REKORA on a new tab
  or after a minute in the background. You get a one-time recovery code at setup.
  It is a screen-lock deterrent, not encryption.
- **Error reporting:** set `NEXT_PUBLIC_ERROR_REPORTING_ENDPOINT` to receive
  redacted client errors and FCP/LCP signals. With it blank, events are printed
  to the browser console. Phone numbers, emails, amounts and 6-digit codes are
  stripped before anything is sent.
- **Privacy & operations:** see [docs/PRIVACY-AND-RETENTION.md](docs/PRIVACY-AND-RETENTION.md),
  [docs/PERFORMANCE-CHECKLIST.md](docs/PERFORMANCE-CHECKLIST.md) and
  [docs/MVP-READINESS.md](docs/MVP-READINESS.md). The in-app `/privacy` page is
  linked from sign-in and Help.

## Pilot limits (T6)

Both preview and Supabase modes enforce generous soft limits per business so the free pilot stays affordable:

- `REKORA_SOFT_LIMIT_MAX_CUSTOMERS` (default `150`)
- `REKORA_SOFT_LIMIT_MAX_SALES_PER_MONTH` (default `500`)

Set either variable in `.env.local` to tighten or relax a limit. When a limit is reached, REKORA shows a clear message and asks the owner to contact support; existing customers and repeated request IDs are never blocked.

## Verification

```bash
npm test -- --run   # Domain & money calculation tests (Vitest)
npm run typecheck
npm run build
```

## Project layout

- `src/lib/money.ts`, `src/lib/dates.ts`, `src/lib/calculations.ts` — Whole-kobo money math, `"45k"` shorthand parsing, `Africa/Lagos` dates, and business rules
- `src/lib/data/repository.ts` — Unified data layer (Supabase or local preview store)
- `supabase/migrations/0001_initial_schema.sql` — Tables, views, triggers, atomic RPC, and RLS policies
- `src/app/` — Next.js App Router pages (`/`, `/sign-in`, `/sales/new`, `/sales/[id]`, `/customers`, `/customers/[id]`, `/owing`, `/help`)
- `tests/` — Automated unit tests for money, balance, limits, privacy redaction and app-lock helpers
- `docs/` — MVP readiness, privacy/retention/backups, and real-device performance checklist
