# REKORA — Technical PRD

**Version:** 1.0 · **Date:** 19 December 2026
**Companion to:** `docs/PRD.md` (product requirements). If the two disagree, the product PRD wins; fix this file.
**Scope:** version one only: sign in, record sale, record payment and balance, customers, Owing list. Voice is specified in section 9 and stays conditional.

## 0. How to read this

- **Decided** = already in the product PRD.
- **Suggested** = my proposal. Nothing marked suggested is chosen until you say so. The tech stack has **not** been chosen by you.
- **TBD** = unknown, repeated in section 12 with what it blocks.
- No code is written here. Data and interfaces are described in plain tables.

**Assumptions (suggested defaults for the five blocking questions in the product PRD):** mobile-first web app; phone number + one-time code to sign in (email as fallback); no offline entry in version one; voice built last and only if interviews support it; one owner per business; naira only.

---

## 1. Technical goals

1. Money is always right: totals, balances and statuses are calculated by the system from stored facts, never typed in.
2. Each owner sees only their own business's data, enforced in the database, not just in the screens.
3. Recording a sale with a payment is fast on a cheap Android phone on slow data (the OPay standard in the product PRD, section 5).
4. A save is never lost and never doubled.
5. Small enough for one person to build and maintain.

## 2. Suggested architecture

| Layer | Suggestion | Why (one line) |
|---|---|---|
| App | Mobile-first web app (installable to the home screen) | Fastest to ship and update; no app-store wait |
| Front-end framework | Next.js with TypeScript | Large community; works well with AI coding agents |
| Database | PostgreSQL (hosted) | Strong with money and relationships; supports row-level rules |
| Auth + database host | Supabase | Sign-in, database and access rules in one place; phone-code sign-in is supported but needs a separate SMS provider |
| Web hosting | Vercel | Simple deploys from the code repository |
| SMS for sign-in codes | TBD | Needs a provider with good delivery and cost in Nigeria; check before committing |
| Voice (conditional) | TBD | Provider chosen only after accent testing (section 9) |
| Error monitoring | A free-tier error tracker (e.g. Sentry) | Know when a save fails in the real world |

**Shape of the system:** the phone's browser talks to the web app; the web app talks to the database through a small set of server-side actions (section 6). The browser never holds any secret key that could read other people's data.

**Why this and not something else:** the stack is a suggestion, chosen because one managed service covers sign-in, data and access rules, which keeps version one buildable by one person. If you prefer another stack, only sections 2, 6 and 7 change; the data rules in sections 3–5 stay the same.

## 3. Data model (plain English)

Every table has: an id, `created_at`, `updated_at`. Every table except `profiles` also carries `business_id` (the owner it belongs to), so access rules are simple: *you may only touch rows where `business_id` is yours.*

**Money:** stored as whole numbers in kobo (₦1 = 100 kobo), never decimals. Shown as naira with commas. Currency is naira only in version one.

**Dates:** stored in UTC, shown in Africa/Lagos time. A "due date" is a calendar date, not a moment in time.

### `businesses`
One per owner. Fields: owner (the signed-in user, unique), business name (optional), created date.

### `customers`
Fields: business, name (required, trimmed), phone (optional), notes (optional), `archived` (yes/no).
Rules: names need not be unique (two customers can both be "Tunde"); the app suggests existing matches as you type to avoid duplicates. A customer can only be removed if they have no sales; otherwise archived.

### `sales`
Fields: business, customer (required; "Walk-in customer" if none given), description (free text, required), `total_kobo` (whole number, greater than 0), `sale_date` (default today), `due_date` (optional), `status_flag` (`active` or `cancelled`), note (optional), `client_request_id` (see idempotency, section 7).
Rules: `due_date` cannot be before `sale_date`. A cancelled sale stays in history and drops out of the Owing list.

### `payments`
Fields: business, sale, `amount_kobo` (greater than 0), `paid_on` (default today), method (`transfer`, `cash`, `other`), note (optional), `kind` (`payment` or `refund`), `reversed` (yes/no), `client_request_id`.
Rules: a payment is never deleted. A mistaken payment is marked reversed (with the reversal recorded in change history). A refund is a payment with kind `refund`.

### `change_history`
Fields: business, which record (table and id), what changed (before and after as text), who, when. Written automatically whenever a sale or payment is corrected, cancelled or reversed. Never editable by the app.

### Calculated values (not stored)
- **Paid so far** = sum of non-reversed `payment` amounts minus sum of non-reversed `refund` amounts for that sale.
- **Balance** = total − paid so far.
- **Status** (derived):
  - `paid`: balance is 0
  - `overdue`: balance > 0, a due date exists, and today (Lagos) is after the due date
  - `owing`: balance > 0 and not overdue (includes sales with no due date)
  - `cancelled`: sale is cancelled
- **Customer owed** = sum of balances of that customer's active sales.

Suggested: provide these through a database view so there is one place where the formula lives.

## 4. Access rules (who sees what)

- Row-level security (the database rule that stops one customer's data being read by another) is **on for every table**.
- Rule for each table: a signed-in user can read and change only rows whose `business_id` belongs to their own business.
- `change_history`: read-only to the owner; written only by the database itself.
- There is no admin screen in version one. If you need to look at data, use the hosting dashboard.
- No service-level secret key is ever sent to the browser or kept in browser storage.

## 5. Business rules the system must enforce

1. Sale total and payment amounts must be whole kobo and greater than 0.
2. A payment may not make paid-so-far exceed the total. If it would, the save is refused with the message "That's more than the customer owes. Please check the amount."
3. A refund may not exceed the paid-so-far.
4. A payment cannot be added to a cancelled sale.
5. Correcting a sale total below what has been paid is refused; the owner must reverse a payment first.
6. Cancelling a sale with payments requires the owner to confirm; the payments remain in history. (Whether the owner must also record a refund is a TBD in section 12.)
7. A paid sale with a corrected lower payment goes back to `owing`; status is always re-derived.
8. A deposit before delivery is a normal part-payment. The system never labels anything overdue unless a due date was set.
9. Duplicate warning: if the same customer, total and date already exist, show "This looks like a sale you already recorded. Save anyway?" (the owner can proceed).

## 6. Operations the app must support

These are the actions the screens need. Whether they are built as server actions or an API is a build detail (TBD with the stack).

| # | Operation | Input | Result | Errors |
|---|---|---|---|---|
| 1 | Request sign-in code | phone (or email) | Code sent | Invalid number; too many tries |
| 2 | Verify code | phone, code | Signed in, business created on first login | Wrong or expired code |
| 3 | Search customers | text | Up to 8 matches, newest activity first | none |
| 4 | Create sale | customer (id or new name), description, total, sale date, optional due date, optional first payment (amount, method), request id | The saved sale with paid, balance, status | Validation; duplicate request returns the original |
| 5 | Add payment | sale, amount, date, method, request id | Updated sale | Over-payment; cancelled sale; duplicate request returns original |
| 6 | Correct sale | sale, new description/total/dates | Updated sale; history entry | Total below paid |
| 7 | Reverse payment | payment, optional reason | Updated sale; history entry | Already reversed |
| 8 | Cancel sale | sale | Sale cancelled; history entry | none |
| 9 | List Owing | optional sort (oldest, biggest) | Sales with balance > 0, with status | none |
| 10 | Get customer | customer | Details, sales, payments, total owed | Not yours / not found |
| 11 | Get sale | sale | Details, payments, history | Not yours / not found |

Operation 4 and 5 are the two that must feel instant; see section 8.

## 7. Reliability: never lost, never doubled

- **Idempotency:** the screen generates a unique `client_request_id` when the owner opens "Record a sale" or "Add payment". Retrying the same request (double tap, weak network) returns the original record instead of creating a second one.
- **All-or-nothing save:** creating a sale with a first payment happens in one database transaction. Either both exist or neither does.
- **Clear failure state:** if the save fails or the connection drops, the screen shows "Not saved yet. Try again" and keeps what the owner typed. If the result is unknown, it checks using the request id before showing the form again.
- **Offline entry:** not in version one (suggested). The app must still load its shell quickly and fail clearly with no network.
- **Backups:** daily database backups, plus a tested restore. Retention period TBD.
- **Time zone:** all "today" and "overdue" decisions use Africa/Lagos.

## 8. Performance and low-end device targets (suggested, to confirm)

| Measure | Suggested target |
|---|---|
| First useful screen on a mid-range Android on 3G/4G | under 3 seconds |
| Save a sale | confirmation shown under 1.5 seconds on normal 4G |
| App size sent to the phone on first load | as small as reasonable; set a budget before building (TBD) |
| Taps to record a repeat-customer sale | 5 or fewer |
| Balance on screen after saving | immediately, from the server's answer |

Practical rules to reach these: no heavy animation libraries, no large images, load only the data a screen needs, show a loading state quickly, test on a real low-cost phone each phase.

Availability target is TBD; reliability is part of what makes OPay feel trustworthy, so set it before launch.

## 9. Voice recording (conditional; build last)

Only build if interviews confirm speaking beats fast typing.

**Flow:** microphone button on the "Record a sale" screen → audio sent for speech-to-text → text interpreted into the same fields as the manual form → the owner reviews and confirms.

**Fields extracted:** customer name, description, total, amount paid, payment method, due date (if spoken).

**Hard rules:**
- Voice only **fills the form**; it never saves by itself. The confirm step is mandatory.
- Anything uncertain is highlighted and left blank, never guessed (amounts, names, payment method).
- Missing required details are asked for in the same warm tone as the rest of the app.
- Amount shorthand ("45k", "forty-five thousand", "45 thousand naira") is normalised to kobo; ambiguous numbers are flagged.
- The original audio is not kept unless needed (retention and consent TBD).

**Before choosing a provider:** build a small test set of real-sounding sales sentences (different accents, Pidgin mixed with English, amounts in several forms) and measure how often the amount, name and payment come out right. Acceptance bar is TBD; suggested: amounts correct without correction in at least 9 of 10 clear recordings.

**Metric to track if shipped:** percentage of voice records corrected before saving.

## 10. Security and privacy

- Sign-in codes expire quickly, are single-use, and are rate-limited per number and per device.
- Sessions expire after inactivity (length TBD). Optional app lock (PIN or fingerprint) in the app (suggested: PIN first).
- All traffic over HTTPS. No secret keys in the browser.
- Customer names and phone numbers are personal data; collect only these. Show a short privacy notice at sign-up. Compliance with Nigerian data-protection law needs checking by someone qualified before launch (TBD; I am not a lawyer).
- No bank details, card numbers or ID numbers are collected or stored.
- Logs must not contain phone numbers or amounts.
- Deleting an account: what is erased and what is retained is TBD.

## 11. Testing plan (what must be proven before launch)

**Automated (money first):**
- Balance and status maths: partial payments, exact payment, overpayment blocked, refund, reversal, cancelled sale, due date today vs yesterday, no due date.
- Whole-kobo handling: ₦45,000 enters, stores and displays as ₦45,000; no rounding drift across many payments.
- Duplicate request: sending the same create twice produces one record.
- All-or-nothing: a failure while saving a payment leaves no half-saved sale.

**Access rules (must pass before any real data):** owner A cannot read, change or guess the ids of owner B's customers, sales, payments or history; unsigned users read nothing.

**Manual, on a real low-cost Android phone on mobile data:** record a sale in under the target time; double tap save; lose connection mid-save; add payments in several steps; reload the app and confirm everything is still there.

**Usability:** watch 3–5 vendors record a real order without help. Where do they stop?

## 12. Open technical questions

| # | Question | Blocks |
|---|---|---|
| T1 | Approve or change the suggested stack (Next.js, Postgres on Supabase, Vercel)? | Phase 1 |
| T2 | Phone-code sign-in: which SMS provider, what cost per code, how reliable in Nigeria? Fall back to email? | Phase 1 (sign-in) |
| T3 | Offline entry in version one: confirm "no". | Data and save design |
| T4 | Cancelling a paid sale: must the owner also record a refund, or can money simply be left on record? | Phase 2 rules |
| T5 | Can a sale have several line items, or is description + total enough? (Suggested: description + total.) | Data model, sale form |
| T6 | Soft limits per business (customers, sales per month) for the free pilot? | Cost control |
| T7 | Data retention, deletion on account closure, backup retention. | Before real data |
| T8 | Hosting region and data-protection requirements. | Before launch |
| T9 | App lock: PIN, fingerprint, or both; where is the secret stored? | Phase 4 |
| T10 | Voice provider, cost per minute, accuracy bar. | Phase 5 (voice only) |
| T11 | Performance budget numbers (first-load size, availability %). | Phase 3 onwards |
| T12 | How will you view usage and errors during the pilot (analytics tool)? | Pilot |

## 13. Suggested technical phases (feeds the build plan)

Each phase ends with something you can check without reading code.

1. **Foundation:** project set up, sign-in works, each owner gets a business. *Check:* two test owners sign in and see empty, separate accounts.
2. **Data and rules:** all tables, access rules, calculated balance and status. *Check:* owner A tries to open owner B's data and is refused; sample sales show correct balances.
3. **Record a sale and payments:** the main flow, idempotency, correction and reversal. *Check:* record a sale with a part-payment on your phone, double-tap save, see one record and the right balance.
4. **Customers and Owing list:** search, customer history, Owing sorted. *Check:* the Owing list matches a hand count of your test data.
5. **Polish and safety:** speed pass on a low-cost phone, app lock, error messages, help page. *Check:* a vendor completes a real order unaided.
6. **Voice (only if validated).**
7. **Pilot:** 3–5 vendors for a week with error monitoring on.

## 14. What I did not decide for you

- The stack, the SMS provider, the voice provider and every number in section 8 are suggestions.
- Nothing here has been checked with real vendors.
- Legal and data-protection requirements need a qualified person's review.
