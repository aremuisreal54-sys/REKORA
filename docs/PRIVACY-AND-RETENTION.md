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
| Receipt details: screenshot fingerprint, amount, date, reference, provider | Stops the same receipt being recorded twice; links evidence to its payment | Only when the owner confirms a payment from a screenshot. The picture itself is never stored |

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
- **Receipt details:** kept while their payment exists; the owner can delete
  them in Help without touching the payment. A claim taken while confirming is
  removed if the payment is not saved, and unlinked claims older than 30 days
  are purged on that business's next import (`repository.claimPaymentEvidence`).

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

## 8. Voice assistant, smart payment capture and shake

All three are **off until the owner turns them on** in Help, and each asks for
consent in plain words first.

**Voice** (`src/lib/ai/`, `/api/ai/interpret-voice`)

- The microphone is used only while the owner is recording; nothing listens in
  the background.
- The spoken note (live transcript, or a short recording where the browser has
  no live speech) is sent to Google's Gemini API to be transcribed and
  interpreted. **Recordings and transcripts are not stored by REKORA.**
- Customer names and open orders are **never sent to the model**; names are
  matched against the owner's own records in the app.
- The result is an untrusted draft. The balance is recomputed in code, the
  owner edits and confirms, and nothing is saved before that.
- The AI endpoints require a signed-in owner wherever sign-in is configured and
  are refused in production without it; they are rate limited per owner.

**Smart payment capture** (`/api/ai/extract-payment`, `payment_evidence`)

- Only a screenshot the owner chooses is read: from the gallery, the file
  picker, or the Android share menu. It is shrunk on the device first.
- The image goes to Gemini to read amount, date, reference and provider.
  **REKORA never stores the picture.**
- Extraction alone writes nothing. When the owner confirms, REKORA takes a
  short-lived claim, saves the payment, then links the claim to it. Only then
  is a row stored: a SHA-256 fingerprint plus the confirmed fields.
- A screenshot is never treated as proof that money arrived; the owner must
  confirm it, and pending or failed receipts are flagged.
- The owner can delete saved receipt details in Help. Deleting them does not
  change the payment.
- Android `MediaProjection` and iOS `ReplayKit` screen capture need native apps
  and are not used. iOS Safari cannot be a share target, so iPhone uses the
  gallery.

**Shake** (`src/lib/shake.ts`)

- Motion is read on the device only while REKORA is the visible tab and the
  feature is on. It is never stored or transmitted.
- It cannot detect shakes while another app is open.

## 9. Pre-pilot checklist

- [ ] Database region recorded.
- [ ] Daily backups enabled; 30-day retention confirmed.
- [ ] Test restore completed and dated.
- [ ] Account-deletion request process agreed (who, how, timeline).
- [ ] Legal/privacy review scheduled, including sending voice and receipt
      images to Google's Gemini API (processor terms, data-residency).
- [ ] `/privacy` page and Help copy reviewed for accuracy.
- [ ] Error-reporting endpoint configured or console fallback accepted.
- [ ] Migrations `0004` and `0005` applied; shake, share-to-REKORA and
      microphone tested on real Android and iPhone devices.
