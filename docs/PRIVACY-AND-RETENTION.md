# REKORA — Privacy, retention and backups

**Status:** pilot guidance, not legal advice. This closes the product-PRD open
questions T7 (retention/deletion/backups) and T8 (hosting region/data
protection) with proposed defaults that must be confirmed before real data.

## 1. What the app stores

| Data | Why | Required? |
|---|---|---|
| Sign-in phone/email, business name | Private account and labels | Phone or email required |
| Customer name | Ties a sale to a person | Required; "Walk-in customer" when blank |
| Customer phone | Sometimes useful for follow-up | Optional |
| Sales: description/items, total, date, optional due date, note | The core record | Required: customer, total, date |
| Payments: amount, date, method, note, kind, reversed flag | Balances and history | Required: sale, amount, date |
| Change history | Corrections to money records stay truthful | Automatic |
| `client_request_id` | Prevents double saves | Automatic |

No bank details, card numbers or ID numbers are collected. Money is stored in
kobo as whole numbers.

## 2. Who can see it

Row-level security is enabled on every table. A signed-in user can only touch
rows whose `business_id` belongs to them. `change_history` is read-only to the
owner and written by the database. No service key is ever sent to the browser.

## 3. Retention (proposed)

- **Active account:** records are kept so customer history remains useful.
- **Money records:** corrected or cancelled, never silently erased.
- **Customer records:** archived if they have sales; deletable only when they
  have no records.
- **Account closure:** on request, export nothing by default, then remove the
  account's rows and derived history. Record the date and who approved it.
- **Logs/monitoring:** redacted. Phone numbers, email addresses, Naira amounts
  and 6-digit codes are stripped by `src/lib/monitoring.ts` before an event
  leaves the device.

## 4. Backups and restore (operator must verify before pilot)

- Use the database provider's automated daily backups. Target retention:
  **30 days**.
- Perform **one test restore** into a scratch project before the first vendor
  gets real data. Record the date and result.
- Never use a production backup for local development without masking phone
  numbers.
- Confirm who is responsible for a restore and how to contact them.

## 5. Hosting region and data protection

- Choose a database region close to the users (West Africa where available)
  and record the choice here before launch.
- Requirements under Nigeria's data-protection law need review by a qualified
  person; this document does not make that determination.
- All traffic must use HTTPS. No secret keys in client bundles.

## 6. App lock limits

The optional PIN lock (`src/lib/app-lock.ts`) stores a salted SHA-256 hash and a
one-time recovery-code hash in `localStorage`, plus a session flag in
`sessionStorage`. It locks on a new tab or after one minute in the background.

It is a **deterrent against a borrowed phone**, not encryption. Someone with
the device and browser tools can clear site data. Do not describe it as
protecting against a determined attacker. If the PIN is forgotten, use the
recovery code shown at setup or sign out; records remain in the account.

## 7. Pre-pilot checklist

- [ ] Database region recorded.
- [ ] Daily backups enabled; 30-day retention confirmed.
- [ ] Test restore completed and dated.
- [ ] Account-deletion request process agreed (who, how, timeline).
- [ ] Legal/privacy review scheduled.
- [ ] `/privacy` page and Help copy reviewed for accuracy.
- [ ] Error-reporting endpoint configured or console fallback accepted.
