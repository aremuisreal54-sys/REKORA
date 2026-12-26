-- Smart Payment Capture: evidence is written only AFTER the owner confirms.
--
-- 0004 stored a "draft" row on import, before any confirmation. That meant:
--   * database writes before the owner had decided anything,
--   * a discarded screenshot stayed "already imported" forever,
--   * nothing ever purged abandoned drafts (delete_expired_payment_evidence
--     was never scheduled).
--
-- This migration moves to a claim-then-link lifecycle:
--   * an UNLINKED row (payment_id is null) is a short-lived claim. It is taken
--     when the owner taps "Confirm & save" so two tabs cannot both record the
--     same screenshot, and it is deleted again if the payment is not saved.
--   * a LINKED row (payment_id set) is confirmed evidence and blocks re-import.
--   * unlinked claims older than 30 days are removed by the application the
--     next time that business imports a receipt
--     (repository.claimPaymentEvidence).
--
-- Raw screenshots are never stored: only a SHA-256 fingerprint and the fields
-- the owner confirmed. RLS stays the row boundary (policy from 0004 is
-- unchanged); table grants carry over to the new columns.

alter table public.payment_evidence drop column if exists status;

alter table public.payment_evidence
  add column if not exists direction text
    check (direction is null or direction in ('received', 'sent', 'unknown')),
  add column if not exists provider text,
  add column if not exists paid_on date,
  add column if not exists claim_request_id text;

-- Rows left by 0004-era code were never linked to a payment (the link always
-- failed), so they carry no financial record and are safe to remove.
delete from public.payment_evidence where payment_id is null;

-- Replaced by the application-level purge described above.
drop function if exists public.delete_expired_payment_evidence();
