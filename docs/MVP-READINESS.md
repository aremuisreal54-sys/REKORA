# REKORA — MVP readiness

This is the working checklist for "v1 complete". Product scope follows
`PRD (2).md`; do not add features beyond it without a decision.

## Must-haves (PRD §4)

| Requirement | State | Where |
|---|---|---|
| Sign in, owner data isolated | Done | `/sign-in`, Supabase Auth + RLS, demo mode for preview |
| Record a sale | Done, now in a modal | `SaleModalProvider`, `RecordSaleForm`; `/sales/new` kept as fallback |
| Record payments, automatic balance | Done | sale detail, `src/lib/calculations.ts` |
| Customers and history | Done | `/customers`, `/customers/[id]` |
| Owing list | Done | `/owing` |
| Help one tap away | Done | `/help`, header link on every screen |
| Corrections keep history | Done | correct/reverse/cancel actions + `change_history` |
| Soft pilot limits | Done | `src/lib/limits.ts`, T6 |

## Polish & safety added for the MVP slice

- Record-a-sale sheet: no page change, bottom-sheet on mobile, backdrop/X/Escape
  close, customer and item suggestions, `45k` shorthand, review step, immediate
  success balance, totals refreshed behind the sheet.
- App lock: optional 4–6 digit PIN, one-time recovery code, locks on new tab or
  after one minute in the background (`/help` settings). Deterrent, not
  encryption.
- Error monitoring: sanitized events, configurable ingest URL, global error and
  rejection capture, FCP/LCP signals (`src/lib/monitoring.ts`, `Telemetry`).
- Privacy: `/privacy` page, sign-in notice, Help link,
  `docs/PRIVACY-AND-RETENTION.md`.
- Email confirmation codes: Supabase Auth Send Email hook → Edge Function →
  Resend, with signature verification and in-memory rate limits. A Next.js
  endpoint (`/api/auth/email-hook`) is kept for self-hosted deployments.
- Performance: `docs/PERFORMANCE-CHECKLIST.md`.

## Still requires a human decision or action before real vendors

1. **SMS provider and cost** (T2): pick Termii or Africa's Talking, confirm
   delivery and price in Nigeria; Supabase SMS hook must point to
   `/api/auth/sms-hook`.
2. **Hosting region and legal review** (T8): record region, get a qualified
   review of Nigerian data-protection requirements.
3. **Backups** (T7): enable daily backups, confirm 30-day retention, do one test
   restore. See privacy doc checklist.
4. **Error/usage view** (T12): set `NEXT_PUBLIC_ERROR_REPORTING_ENDPOINT` to a
   real ingest URL, or accept console-only during the pilot.
5. **Interviews** (3–5 vendors): validate the problem, the entry speed and,
   since voice is conditional (T10), whether speaking beats typing.
6. **Duplicate/payment rules** (T4): confirm whether cancelling a paid sale also
   requires a refund record. Current build keeps payments in history.
7. **Resend sender domain**: verify a domain in Resend and set
   `RESEND_FROM_EMAIL` before onboarding arbitrary email addresses;
   `onboarding@resend.dev` only sends to the account owner's address.
8. **Success metric**: agree the actual pilot success number (PRD §14).
9. **Name/domain/handles** and brand approval (PRD §15, questions 19–20).

Not in v1 by decision: customer reminders, customer messaging, monthly
summaries, expenses, inventory, bank integration, holding money, staff
accounts, native store apps, and voice unless interviews validate it.

## Verification for every change

```bash
npm run typecheck
npm test -- --run
npm run build
```

Then check in a browser at `http://localhost:3001/`: sign in, open the sale
sheet from Home and bottom nav, save a part-payment sale, verify the success
balance and refreshed totals, check Escape/backdrop close, and open `/help` and
`/privacy`.
