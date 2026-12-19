-- REKORA v1 Initial PostgreSQL / Supabase Schema
-- Enforces kobo integers, Africa/Lagos calendar dates, RLS isolation, idempotency, and audit history.

create extension if not exists "pgcrypto";

-- Helper: updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. Businesses (one per owner)
create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger businesses_set_updated_at
  before update on public.businesses
  for each row execute function public.set_updated_at();

-- Helper: current authenticated user's business_id
create or replace function public.current_business_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.businesses where owner_id = auth.uid() limit 1;
$$;

-- 2. Customers
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  phone text,
  notes text,
  archived boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists customers_business_name_idx
  on public.customers (business_id, archived, name);

create trigger customers_set_updated_at
  before update on public.customers
  for each row execute function public.set_updated_at();

-- 3. Sales
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  description text not null check (char_length(trim(description)) > 0),
  total_kobo bigint not null check (total_kobo > 0),
  sale_date date not null default (timezone('Africa/Lagos', now()))::date,
  due_date date,
  status_flag text not null default 'active' check (status_flag in ('active', 'cancelled')),
  note text,
  client_request_id text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint sales_due_after_sale check (due_date is null or due_date >= sale_date),
  constraint sales_idempotency_unique unique (business_id, client_request_id)
);

create index if not exists sales_business_date_idx
  on public.sales (business_id, sale_date desc, created_at desc);

create index if not exists sales_customer_idx
  on public.sales (business_id, customer_id);

create trigger sales_set_updated_at
  before update on public.sales
  for each row execute function public.set_updated_at();

-- 4. Payments (never deleted; reversals set reversed = true)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete restrict,
  amount_kobo bigint not null check (amount_kobo > 0),
  paid_on date not null default (timezone('Africa/Lagos', now()))::date,
  method text not null check (method in ('transfer', 'cash', 'other')),
  note text,
  kind text not null default 'payment' check (kind in ('payment', 'refund')),
  reversed boolean not null default false,
  client_request_id text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint payments_idempotency_unique unique (business_id, client_request_id)
);

create index if not exists payments_sale_idx
  on public.payments (business_id, sale_id, paid_on desc);

create trigger payments_set_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- 5. Change History (append-only via database triggers; read-only to app)
create table if not exists public.change_history (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  table_name text not null check (table_name in ('sales', 'payments')),
  record_id uuid not null,
  summary text not null,
  before_text text,
  after_text text,
  changed_by uuid not null default auth.uid(),
  changed_at timestamptz not null default timezone('utc', now())
);

create index if not exists change_history_record_idx
  on public.change_history (business_id, table_name, record_id, changed_at desc);

-- Triggers to record corrections, cancellations, and reversals automatically
create or replace function public.log_sale_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (
    old.description is distinct from new.description or
    old.total_kobo is distinct from new.total_kobo or
    old.sale_date is distinct from new.sale_date or
    old.due_date is distinct from new.due_date or
    old.status_flag is distinct from new.status_flag or
    old.note is distinct from new.note
  ) then
    insert into public.change_history (
      business_id,
      table_name,
      record_id,
      summary,
      before_text,
      after_text,
      changed_by
    ) values (
      new.business_id,
      'sales',
      new.id,
      case
        when old.status_flag = 'active' and new.status_flag = 'cancelled' then 'Sale cancelled'
        else 'Sale corrected'
      end,
      format('%s · ₦%s · due %s · %s', old.description, (old.total_kobo / 100), coalesce(old.due_date::text, 'none'), old.status_flag),
      format('%s · ₦%s · due %s · %s', new.description, (new.total_kobo / 100), coalesce(new.due_date::text, 'none'), new.status_flag),
      coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
    );
  end if;
  return new;
end;
$$;

create trigger sales_log_changes
  after update on public.sales
  for each row execute function public.log_sale_changes();

create or replace function public.log_payment_reversal()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (old.reversed = false and new.reversed = true) then
    insert into public.change_history (
      business_id,
      table_name,
      record_id,
      summary,
      before_text,
      after_text,
      changed_by
    ) values (
      new.business_id,
      'payments',
      new.id,
      'Payment reversed',
      format('₦%s (%s) active', (old.amount_kobo / 100), old.method),
      format('₦%s (%s) reversed', (new.amount_kobo / 100), new.method),
      coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
    );
  end if;
  return new;
end;
$$;

create trigger payments_log_reversal
  after update on public.payments
  for each row execute function public.log_payment_reversal();

-- Calculated views (single source of truth for derived balances & statuses)
create or replace view public.sales_with_balance
with (security_invoker = true) as
select
  s.*,
  c.name as customer_name,
  c.phone as customer_phone,
  coalesce(
    sum(
      case
        when p.reversed then 0
        when p.kind = 'payment' then p.amount_kobo
        when p.kind = 'refund' then -p.amount_kobo
        else 0
      end
    ),
    0
  )::bigint as paid_kobo,
  (
    s.total_kobo - coalesce(
      sum(
        case
          when p.reversed then 0
          when p.kind = 'payment' then p.amount_kobo
          when p.kind = 'refund' then -p.amount_kobo
          else 0
        end
      ),
      0
    )
  )::bigint as balance_kobo,
  case
    when s.status_flag = 'cancelled' then 'cancelled'
    when (
      s.total_kobo - coalesce(
        sum(
          case
            when p.reversed then 0
            when p.kind = 'payment' then p.amount_kobo
            when p.kind = 'refund' then -p.amount_kobo
            else 0
          end
        ),
        0
      )
    ) <= 0 then 'paid'
    when s.due_date is not null and (timezone('Africa/Lagos', now()))::date > s.due_date then 'overdue'
    else 'owing'
  end as status
from public.sales s
join public.customers c on c.id = s.customer_id
left join public.payments p on p.sale_id = s.id
group by s.id, c.name, c.phone;

create or replace view public.customers_with_summary
with (security_invoker = true) as
select
  c.*,
  coalesce(sum(case when swb.status_flag = 'active' then swb.balance_kobo else 0 end), 0)::bigint as total_owed_kobo,
  count(swb.id)::int as sales_count,
  count(case when swb.status_flag = 'active' and swb.balance_kobo > 0 then 1 end)::int as open_sales_count,
  coalesce(max(swb.updated_at), c.updated_at) as last_activity_at
from public.customers c
left join public.sales_with_balance swb on swb.customer_id = c.id
group by c.id;

-- Row-Level Security (strict business isolation)
alter table public.businesses enable row level security;
alter table public.customers enable row level security;
alter table public.sales enable row level security;
alter table public.payments enable row level security;
alter table public.change_history enable row level security;

create policy "businesses_owner_select" on public.businesses
  for select using (owner_id = auth.uid());

create policy "businesses_owner_insert" on public.businesses
  for insert with check (owner_id = auth.uid());

create policy "businesses_owner_update" on public.businesses
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "customers_business_all" on public.customers
  for all using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

create policy "sales_business_select" on public.sales
  for select using (business_id = public.current_business_id());

create policy "sales_business_insert" on public.sales
  for insert with check (business_id = public.current_business_id());

create policy "sales_business_update" on public.sales
  for update using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

create policy "payments_business_select" on public.payments
  for select using (business_id = public.current_business_id());

create policy "payments_business_insert" on public.payments
  for insert with check (business_id = public.current_business_id());

create policy "payments_business_update" on public.payments
  for update using (business_id = public.current_business_id())
  with check (business_id = public.current_business_id());

-- change_history is strictly read-only from the client
create policy "change_history_business_select" on public.change_history
  for select using (business_id = public.current_business_id());

-- Atomic RPC: create sale + optional first payment in one transaction
create or replace function public.create_sale_atomic(
  p_customer_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_description text,
  p_total_kobo bigint,
  p_sale_date date,
  p_due_date date,
  p_note text,
  p_first_payment_kobo bigint,
  p_first_payment_method text,
  p_client_request_id text
)
returns uuid
language plpgsql
security invoker
as $$
declare
  v_business_id uuid;
  v_existing_sale_id uuid;
  v_customer_id uuid;
  v_sale_id uuid;
begin
  v_business_id := public.current_business_id();
  if v_business_id is null then
    raise exception 'No business found for current owner';
  end if;

  -- Idempotency check
  select id into v_existing_sale_id
  from public.sales
  where business_id = v_business_id and client_request_id = p_client_request_id
  limit 1;

  if v_existing_sale_id is not null then
    return v_existing_sale_id;
  end if;

  if p_first_payment_kobo is not null and p_first_payment_kobo > p_total_kobo then
    raise exception 'That''s more than the customer owes. Please check the amount.';
  end if;

  -- Resolve customer or create Walk-in / named customer
  if p_customer_id is not null then
    select id into v_customer_id
    from public.customers
    where id = p_customer_id and business_id = v_business_id;
    if v_customer_id is null then
      raise exception 'Customer not found';
    end if;
  else
    insert into public.customers (business_id, name, phone)
    values (
      v_business_id,
      coalesce(nullif(trim(p_customer_name), ''), 'Walk-in customer'),
      nullif(trim(p_customer_phone), '')
    )
    returning id into v_customer_id;
  end if;

  insert into public.sales (
    business_id,
    customer_id,
    description,
    total_kobo,
    sale_date,
    due_date,
    note,
    client_request_id
  ) values (
    v_business_id,
    v_customer_id,
    trim(p_description),
    p_total_kobo,
    coalesce(p_sale_date, (timezone('Africa/Lagos', now()))::date),
    p_due_date,
    nullif(trim(p_note), ''),
    p_client_request_id
  )
  returning id into v_sale_id;

  if p_first_payment_kobo is not null and p_first_payment_kobo > 0 then
    insert into public.payments (
      business_id,
      sale_id,
      amount_kobo,
      paid_on,
      method,
      kind,
      client_request_id
    ) values (
      v_business_id,
      v_sale_id,
      p_first_payment_kobo,
      coalesce(p_sale_date, (timezone('Africa/Lagos', now()))::date),
      coalesce(p_first_payment_method, 'transfer'),
      'payment',
      p_client_request_id || ':first'
    );
  end if;

  return v_sale_id;
end;
$$;
