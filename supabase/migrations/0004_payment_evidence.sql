-- REKORA Smart Payment Capture: evidence metadata (no raw screenshot bytes stored).
-- Raw payment screenshots are processed in memory only and never persisted on the server.
-- This table supports duplicate detection, linking evidence to a confirmed payment,
-- owner-scoped access control, and deletion/retention.

create table if not exists public.payment_evidence (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  image_hash text not null check (char_length(image_hash) between 32 and 128),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  extracted jsonb not null default '{}'::jsonb,
  reference text,
  amount_kobo bigint check (amount_kobo is null or (amount_kobo > 0 and amount_kobo <= 10000000000)),
  status text not null default 'draft' check (status in ('draft', 'confirmed', 'discarded', 'deleted')),
  payment_id uuid references public.payments(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (business_id, image_hash)
);

create index if not exists payment_evidence_business_created_idx
  on public.payment_evidence (business_id, created_at desc);

create trigger payment_evidence_set_updated_at
  before update on public.payment_evidence
  for each row execute function public.set_updated_at();

alter table public.payment_evidence enable row level security;

drop policy if exists "Business owner manages own payment evidence" on public.payment_evidence;
create policy "Business owner manages own payment evidence"
  on public.payment_evidence
  for all
  using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

-- RLS is the row boundary; these are table privileges for the authenticated role.
grant select, insert, update, delete on table public.payment_evidence to authenticated;

-- Explicit retention helper: delete discarded/old evidence metadata older than 90 days.
create or replace function public.delete_expired_payment_evidence()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  with removed as (
    delete from public.payment_evidence
    where status in ('discarded', 'deleted')
      and created_at < timezone('utc', now()) - interval '90 days'
    returning 1
  )
  select count(*) into deleted_count from removed;
  return deleted_count;
end;
$$;
