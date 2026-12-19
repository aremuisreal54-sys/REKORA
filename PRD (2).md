# REKORA — PRD

**Version:** 1.0 (supersedes discovery draft v0.1) · **Date:** 19 December 2026
**Status:** Ready for build planning once the blocking open questions in section 14 are answered.
**Tagline:** Your business, in good hands.

> Version one helps **online vendors in Nigeria** to **record every sale and every payment in a few taps, so they always know who still owes them and how much**. It does **sale recording, payment recording with automatic balances, customer history, and an "Owing" list**. It doesn't do **customer-facing reminders, monthly summaries, expenses, inventory, bank connections or holding money** yet. It works if **TBD (suggested: after one week, at least 3 of the first 5 vendors have recorded their real orders without you sitting next to them, and at least 1 says they would pay)**.

How to read this document: **Decided** = you told me or it is in your earlier record. **Suggested** = my proposal, written in the body only where it directly serves your request for an OPay-level ease of use; every other suggestion lives in section 14 for you to accept or reject. **TBD** = unknown, repeated in section 14.

---

## 1. Summary

REKORA is a friendly business companion for everyday small business owners. Version one is one small thing done very well: an online vendor records a sale, records what the customer has paid, and sees what is still owed. It must feel as effortless as sending money on OPay.

First segment: online vendors in Nigeria selling through Instagram, WhatsApp, TikTok, Facebook Marketplace and similar. Which category (fashion, beauty/skincare, electronics, food) comes first is TBD.

## 2. Problem

*Hypothesis, not yet verified with vendors.* Online vendors manage orders, payments and balances with a mix of notebooks, WhatsApp chats, bank alerts, spreadsheets and memory. They struggle to answer: What did I sell? How much has this customer paid? How much is left? Who do I need to follow up? What did this customer buy before?

Possible consequences to verify: forgotten follow-ups, wrong records, time lost scrolling chats and alerts, disputes about amounts paid, and slow business decisions.

Status: **problem not yet checked with users.** You expect to reach 3–5 vendors. See section 14.

**Your example of the core moment (decided):**
> "I sold three shirts for ₦45,000. The customer paid ₦30,000 by transfer and owes me ₦15,000."

## 3. Users and roles

| Role | Can | Can't |
|---|---|---|
| Business owner (only role in version one) | Sign in, record sales and payments, manage their own customers, see their own Owing list, correct mistakes | See any other business's data |

No staff accounts, no customer logins in version one (decided: small team and multi-branch are out of scope).

## 4. Version one scope

### Must-haves

1. **Record a sale** — the starting point of every record.
2. **Record payments and see the balance** — the heart of "who owes me".
3. **Customers and their history** — every sale belongs to a customer; the owner can see what each one bought and paid.
4. **Owing list** — one screen showing every unpaid balance, so the owner knows who needs attention.

Foundation (needed to keep each owner's data private, not counted as a feature): **Sign in.** Method TBD.

### Conditional on interviews

- **Voice recording** — kept in the plan because it is central to the REKORA idea, but built only if interviews show speaking beats fast typing and accuracy is good enough for money. If included, it is a faster way to fill the same "Record a sale" screen, never a separate flow.

### Not in version one (and why)

| Feature | Why it waits |
|---|---|
| Reminders to the owner (push/SMS/WhatsApp) | Needs evidence that follow-up is the real pain; channel and cost TBD |
| Messaging customers directly | Needs a consent model and an approved channel |
| Monthly business summary | Only useful after reliable records exist |
| Expenses, inventory, payroll, tax | Not the one job |
| Bank or payment integration | Adds cost and risk; proof of payment is manual in v1 |
| Holding, moving or lending money | Out of scope; REKORA records money, it never touches it |
| Staff accounts, multi-branch | One owner per business in v1 |
| Native iOS/Android store apps | A mobile-first web app comes first (see section 14) |

## 5. Ease of use: the OPay standard

You asked for products as seamless as OPay. This section turns that into requirements. It matters because it shapes every screen.

### What OPay's ease actually is

From public reporting, OPay is praised for speed and reliability, for suggesting the bank as soon as you type an account number, for quick sign-up with a phone number, and for security features such as face verification on large transactions. Its wider edge is not only the app: it has more than 500,000 agents, an app preinstalled on Tecno, Infinix and Itel phones, and years of free or cheap transfers. *(Sources: TechCabal, Nairametrics, Lendsqr, 2023–2026.)*

**What this means for REKORA:** we cannot copy OPay's distribution. We can copy its discipline: one job, very few steps, the app already knows what it can know, and the user always sees clearly what happened. REKORA's edge must come from understanding one thing generic tools handle badly: a deposit or agreed instalment is not a debt.

### Ease-of-use requirements (apply to every must-have)

1. **Speed target.** A returning owner can record a typical sale with a payment in the fewest taps possible. Target number TBD (suggested: under 20 seconds, 5 taps or fewer for a repeat customer).
2. **Never ask what we can already know.** Today's date is pre-filled. A customer name offers suggestions as the owner types (the way OPay suggests the bank). Items and prices the owner used before are offered again.
3. **One main action per screen.** Each screen has one obvious next step.
4. **Show the result at once.** After saving, the owner sees the sale, amount paid and balance, with a clear success message.
5. **Plain, warm language.** "The customer still has ₦15,000 to pay," never "outstanding receivable". Naira amounts shown with commas; shorthand like "45k" accepted when typing.
6. **Mistakes are easy to fix.** Every record can be corrected; money records are corrected, not silently erased (see rules).
7. **Safe by default.** Nothing about money is saved until the owner confirms. The app can be locked so a borrowed phone cannot open the records (method TBD).
8. **Works on a cheap Android phone on slow data.** Clear feedback when something fails, and no lost entries (offline behaviour TBD).
9. **Help is one tap away.** A visible way to contact support from inside the app.

## 6. User stories

1. **Record a sale.** As a vendor, I want to record a sale so that I have a reliable record of what I sold, to whom, and for how much.
   - Done when: I can enter customer, what was sold and total, review it, confirm, and see it saved with a success message.
2. **Record a payment.** As a vendor, I want to record what a customer has paid so that I can tell money received from the total.
   - Done when: I can add an amount to a sale (at creation or later), see the new balance immediately, and see every payment listed with its date and method.
3. **See the balance.** As a vendor, I want to see what is left to pay on each sale so that I know what is still outstanding.
   - Done when: every sale shows total, paid so far, and balance; a fully paid sale shows "Paid".
4. **Customer history.** As a vendor, I want each sale and payment tied to a customer so that I can see everything about that customer in one place.
   - Done when: I can open a customer and see their sales, payments and total still owed.
5. **Owing list.** As a vendor, I want one list of everyone who owes me so that I know whom to follow up with.
   - Done when: the list shows each customer or sale with a balance, with the biggest or oldest easy to find; opening an item shows its details.
6. **Sign in.** As a vendor, I want my records private to me so that no one else can see my customers or sales.
   - Done when: I can sign in and only see my own business's data.
7. *(Conditional)* **Voice.** As a vendor, I want to say a sale aloud so that I do not have to type it.
   - Done when: I speak, see what the app understood, fix anything wrong, and confirm; nothing uncertain is saved without my confirmation.

## 7. Key flows

**A. Record a sale (manual)**
1. Owner taps "Record a sale" from the home screen.
2. Picks or types a customer (suggestions appear as they type; a new name creates a customer).
3. Enters what was sold and the total (whole naira).
4. Enters amount paid so far (can be 0) and, if some is unpaid, optionally an agreed due date.
5. Reviews the summary and confirms.
6. Sees the saved sale: total, paid, balance.
- *If the amount paid is more than the total:* the app stops and asks the owner to check. *If the connection drops while saving:* the owner is told clearly whether it saved; the same sale is never saved twice by retrying.

**B. Record a payment on an existing sale**
1. Owner opens the sale (from Owing, the customer, or the home screen).
2. Taps "Add payment", enters amount, date (today pre-filled) and method.
3. Sees the new balance before confirming; confirms.
4. Sale and customer totals update at once; if the balance reaches 0 the sale shows "Paid".

**C. Check who owes me**
1. Owner opens "Owing".
2. Sees all sales with a balance, with the due date where one was set.
3. Opens one to see details and add a payment.

**D. Correct a mistake**
1. Owner opens a sale or payment and chooses "Correct".
2. Changes the amount or detail; the change is recorded in the history.

**E. Voice (conditional)** — Owner taps the microphone on the "Record a sale" screen and speaks. The app fills the fields, highlights anything it is unsure about, asks for any missing detail ("How much has the customer paid?"), and waits for the owner to confirm.

## 8. Data

Plain-English list of what the app stores. Every item belongs to one business and is visible only to that business's owner.

- **Business/owner:** name, sign-in details, business name (optional). Required: sign-in details.
- **Customer:** name (required), phone number (optional). Belongs to one business.
- **Sale:** customer, what was sold (free text), total, date, optional due date, status (paid / part-paid), optional note. Required: customer, total, date.
- **Payment:** the sale it belongs to, amount, date, method (transfer, cash, other), optional note. Required: sale, amount, date.
- **Change history:** what changed on a sale or payment, when. Required for money records.

**Money** is stored as whole numbers in the smallest unit (kobo) and shown as naira, so no rounding errors can creep in. The balance of a sale is always calculated from the total and its payments, never typed in by hand.

Deletion and retention rules: TBD (see section 8 rules and section 14).

## 9. Rules and edge cases

**Decided:**
- A deposit or part-payment is **not** automatically debt, and a part-paid sale is **not** automatically overdue. "Overdue" only applies when an agreed due date has passed.
- A sale with no due date shows as "Owing", not "Overdue".
- Nothing uncertain is saved without the owner's confirmation. This applies doubly to voice.
- REKORA does not claim a complete picture of the business, only of what has been recorded.
- Expenses are not added by assumption.

**Still to decide (suggested defaults in section 14):** overpayments, refunds and reversals, cancelled orders after payment, duplicate sales, a sale with no customer name, a customer with several open orders, multiple payment methods on one sale, what can be deleted, behaviour with no internet.

## 10. Integrations

None required for version one. If kept: speech recognition (voice) and a notification service (owner reminders, later). Provider, cost and consent are TBD and must not be chosen before the interviews.

## 11. Pages (proposed)

| Page | Address | Purpose |
|---|---|---|
| Sign in | `/sign-in` | Get into the owner's business |
| Home | `/` | Shortcut to "Record a sale", total still owed, recent sales |
| Record a sale | `/sales/new` | The main flow (voice button here if included) |
| Sale detail | `/sales/[id]` | Total, payments, balance, add payment, correct |
| Customers | `/customers` | Search and open customers |
| Customer detail | `/customers/[id]` | Their sales, payments, total owed |
| Owing | `/owing` | Every unpaid balance |
| Help | `/help` | Contact support |

## 12. Look and feel and tone

Friendly, modern, approachable; reliable but never like intimidating accounting software.

- Colours (proposed, not final): Forest green `#176B52`, Soft mint `#BDE8D3`, Warm cream `#FFF4E5`, Deep charcoal `#263B35`, White.
- Fonts (proposed): Plus Jakarta Sans for headings, Inter for body.
- Logo: start with a wordmark; explore a speech-bubble plus checkmark symbol that stays clear at small app-icon size. Avoid calculators and coins.
- Voice of the copy: friendly, clear, encouraging, confident, helpful, professional. Never corporate, robotic, pushy, condescending or childish.
  - "Got it! Your sale has been recorded."
  - "The customer still has ₦15,000 to pay."
  - "I need one more detail. How much has the customer paid?"
- Emotional message: "You don't have to keep everything in your head." Never imply the owner is unprofessional for using notebooks or chats today.
- Brand audience: everyday small business owners. First product segment: online vendors.

## 13. Non-functional requirements

- **Devices and connection:** mobile-first; works well on a low-cost Android phone on slow data. Supported browsers and devices TBD.
- **Accuracy:** balances and totals are always calculated, never hand-edited. Calculations are tested.
- **Privacy and security:** each owner sees only their own data; no secret keys in the app's front end; only the data needed is collected; customer phone numbers are personal data. Retention, deletion, backup and recovery TBD.
- **Reliability:** a confirmed record is never lost; failures are explained plainly.
- **Performance and availability targets:** TBD. Reliability is part of the OPay standard, so these should be set before launch.

## 14. Success

**Discovery (before building):** number of vendors interviewed; how many independently describe the same problem; how often it happens; what it costs in naira, time or customers; what they use and pay for today.

**Version one works if:** TBD (suggested in the statement at the top). Targets are not invented until baseline interviews are done.

## 15. Open questions

Each question names what it blocks. Answer the **blocking** ones first.

**Blocking build planning**
1. **Who is the first vendor category?** Fashion, beauty, electronics or food? (Which can you reach most easily?) — *blocks: wording of the first sale form, Phase 2.*
2. **Sign-in method.** Suggested: phone number plus a one-time code, since vendors live on their phones and OPay sign-up is phone-based. Cost and delivery of codes in Nigeria need checking. Email is the fallback. — *blocks: Phase 1.*
3. **Web app or store app first?** Suggested: a mobile-first web app that can be added to the home screen, because it ships faster and updates instantly. — *blocks: stack choice, Phase 1.*
4. **Does the first release work offline?** Suggested: no; clear failure messages and no duplicate saves. Offline entry is a later phase. — *blocks: data and reliability design.*
5. **Is voice in or out of the first release?** Suggested: decide after the first interviews; build typing first because voice reuses the same screen. — *blocks: Phase 5 only.*

**Rules to decide** (suggested defaults in brackets)
6. Overpayment: block and ask the owner to check. [suggested]
7. Cancelled or refunded: mark the sale cancelled and record a refund payment so history stays. [suggested]
8. Duplicate sale: warn if the same customer, total and date already exist. [suggested]
9. No customer name: use "Walk-in customer" and allow naming later. [suggested]
10. Delete: money records can be corrected or cancelled, not erased; the owner can delete a customer only if they have no records. [suggested]
11. Due dates: optional on every sale. [suggested, since you said deposits are not debt]
12. Minimum customer details: name only, phone optional. [suggested]
13. App lock (PIN or fingerprint): in or out for v1? [suggested: in, simple]

**Customer and commercial (from interviews)**
14. How often do vendors sell on credit, take deposits or instalments? How often are payments forgotten or disputed?
15. What does it cost them in naira and time? What do they use today and why is it not enough?
16. Are they already paying for a tool? Who pays: owner only?
17. Price and model (monthly, one-off, per use, free tier)? Floated test ranges only, not decisions: ₦2,000–₦3,000 for a 30-day pilot; ₦1,500–₦10,000 monthly tiers.
18. Which languages, accents and expressions must voice support (Pidgin, Yoruba-accented English, "45k")?

**Brand and launch**
19. Are the colours, fonts, logo direction and tagline approved?
20. Are the REKORA name, trademark, domain and social handles available?

**Assumptions made while writing**
- One owner per business; whole-naira amounts; naira only.
- Reminders to the owner are *not* version one, even though they are part of the long-term idea.
- Version-one success check is a suggestion, not your number.
- I added no feature you did not mention. The OPay ease-of-use principles are my interpretation of your request.

## 16. Competitors and differentiation

Products to audit properly (current capabilities, prices and segments **not yet verified**): Talia, Tali, Ugazi, Luca, Owelet, Bumpa, SabiBooks, ROVA, Bukki, QuickBooks, Xero, Wave, Zoho Books, Sage, Settl, TradePal Africa.

"Voice plus debt tracking" is **not** a differentiator by itself. Hypotheses to test: better understanding of how Nigerian vendors actually speak and write amounts; a follow-up model that separates deposit, instalment, due and overdue; speed of entry better than a notebook or a WhatsApp search; one workflow designed around one vendor category.

## 17. Risks

| Risk | Reduce it by |
|---|---|
| The problem is not frequent or costly | Interviews about recent, real examples |
| Basic features already exist elsewhere | Test actual workflows; build around the deposit-versus-debt gap |
| Owners won't keep entering records | Make entry faster than their current habit (the OPay standard above) |
| Wrong voice transcription of money | Always review before saving; make voice optional |
| Wrongly calling instalments "overdue" | Due dates and the rules in section 9 |
| Users won't pay | Ask about current spending; offer a paid pilot early |
| Scope grows | Hold to the four must-haves until evidence says otherwise |
| Name is taken | Clear the name before spending on the brand |

## 18. Next steps

1. Answer the five blocking questions in section 15.
2. Interview 3–5 vendors using recent real orders as the topic (script in the earlier discovery record). Do not ask "would you use an AI app?".
3. Update this PRD with what you learn, then write the build plan and start Phase 1.
