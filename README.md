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

## Pilot limits (T6)

Both preview and Supabase modes enforce generous soft limits per business so the free pilot stays affordable:

- `REKORA_SOFT_LIMIT_MAX_CUSTOMERS` (default `150`)
- `REKORA_SOFT_LIMIT_MAX_SALES_PER_MONTH` (default `500`)

Set either variable in `.env.local` to tighten or relax a limit. When a limit is reached, REKORA shows a clear message and asks the owner to contact support; existing customers and repeated request IDs are never blocked.

## Verification

```bash
npm test       # Domain & money calculation tests (Vitest)
npm run typecheck
npm run build
```

## Project layout

- `src/lib/money.ts`, `src/lib/dates.ts`, `src/lib/calculations.ts` — Whole-kobo money math, `"45k"` shorthand parsing, `Africa/Lagos` dates, and business rules
- `src/lib/data/repository.ts` — Unified data layer (Supabase or local preview store)
- `supabase/migrations/0001_initial_schema.sql` — Tables, views, triggers, atomic RPC, and RLS policies
- `src/app/` — Next.js App Router pages (`/`, `/sign-in`, `/sales/new`, `/sales/[id]`, `/customers`, `/customers/[id]`, `/owing`, `/help`)
- `tests/` — Automated unit tests for money and balance rules
