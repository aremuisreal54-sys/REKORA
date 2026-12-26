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
4. Email confirmation codes are sent through Resend by a Supabase Auth **Send Email** hook:
   - Set `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `SEND_EMAIL_HOOK_SECRET` as Supabase secrets (`supabase secrets set ...`).
   - Deploy `supabase/functions/send-email` with `supabase functions deploy send-email --no-verify-jwt`.
   - Point Authentication -> Hooks -> Send Email to `https://<project-ref>.supabase.co/functions/v1/send-email` using the same `SEND_EMAIL_HOOK_SECRET`.
   - `onboarding@resend.dev` only delivers to the Resend account owner's address. Set `RESEND_FROM_EMAIL` to a verified domain before inviting other email addresses.
   - A fallback Next.js endpoint also exists at `/api/auth/email-hook` for self-hosted deployments.
5. **Google sign-in (optional):** create a Google Cloud OAuth 2.0 Client ID (Web application) with authorized redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, then in Supabase **Authentication -> Providers -> Google** enable it and paste the Client ID and Client Secret. `GET /auth/v1/settings` reports whether Google and phone are enabled; the app reads it so the front-page buttons behave correctly.
6. **Local test number without SMS:** Supabase **Authentication -> Phone** test OTP number `2348000000000` with code `123456` works without any SMS provider (configured until 2027-12-31). Enter `0800 000 0000` on the front page.
7. The front page (`/`) offers **Sign in**, **Create account** (phone or email code) and **Continue with Google** inline; signed-in owners go straight to their dashboard, and `/sign-in` remains available as a standalone page. `/site` is the longer marketing page.
8. Check readiness anytime at `GET /api/health`.

## Recording a sale (quick sheet)

Tapping **Record a sale** on Home or **Record** in the bottom navigation opens
a sheet in place — no page change. It keeps your current screen behind it,
suggests people and items you used before, understands `45k`, shows the balance
before you confirm, and refreshes the totals behind the sheet the moment a sale
is saved. Close it with the X, the backdrop, or the Escape key. The
`/sales/new` page still works as a direct-link fallback.

## Voice assistant and smart payment capture

Both are optional and off until you turn them on under **Help → Voice & smart payment capture**. Each asks for your consent first.

- **Voice:** tap the mic in the app header (or **Speak a sale** on Home) and say what happened, for example *"I sold three shirts for forty-five thousand naira. The customer paid thirty thousand by transfer."* REKORA asks about anything missing, shows an editable draft, and saves only after you confirm. Browsers without live speech support record a short clip instead, and you can always type.
- **Receipt capture:** choose a payment screenshot, or on an installed Android app share it to REKORA. REKORA reads the amount, date and reference, and you confirm it as money received or money you sent (a refund). A receipt that only says "Transfer successful" doesn't say which side you were on, so REKORA asks you to choose and never decides for you. The same receipt cannot be recorded twice.
- **Shake (optional):** with REKORA open on screen, shake your phone to open receipt import.

These need `GOOGLE_API_KEY` (server-only). A web app cannot capture another app's screen or detect shakes while another app is open; iPhone users import from the gallery. Payment capture also needs migrations `0004` and `0005`. See [docs/PRIVACY-AND-RETENTION.md](docs/PRIVACY-AND-RETENTION.md).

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
npm test -- --run   # Domain, money, AI routes, capture and migration tests (Vitest)
npm run typecheck
npm run build
```

`tests/migrations-rls.test.ts` runs the real `supabase/migrations` files on an embedded Postgres ([PGlite](https://pglite.dev), a dev dependency) with a stand-in for Supabase Auth, and checks row-level security and constraints.

## Project layout

- `src/lib/money.ts`, `src/lib/dates.ts`, `src/lib/calculations.ts` — Whole-kobo money math, `"45k"` shorthand parsing, `Africa/Lagos` dates, and business rules
- `src/lib/data/repository.ts` — Unified data layer (Supabase or local preview store)
- `supabase/migrations/0001_initial_schema.sql` — Tables, views, triggers, atomic RPC, and RLS policies
- `src/app/` — Next.js App Router pages (`/`, `/sign-in`, `/sales/new`, `/sales/[id]`, `/customers`, `/customers/[id]`, `/owing`, `/help`)
- `src/app/site/` — Public marketing website (landing page) at `/site`, with its own header/footer in `src/components/site/`; it links straight into the app and is listed as a public path in `src/middleware.ts`
- `tests/` — Automated unit tests for money, balance, limits, privacy redaction and app-lock helpers
- `docs/` — MVP readiness, privacy/retention/backups, and real-device performance checklist
