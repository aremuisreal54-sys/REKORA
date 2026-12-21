-- PostgREST runs signed-in user requests as the `authenticated` role.
-- Tables in public had RLS policies but no role grants, so every query failed
-- with "permission denied" (including the first sign-in business lookup/insert).
-- Row-Level Security remains the row isolation mechanism; these are table grants.

grant usage on schema public to authenticated;

grant select, insert, update on table public.businesses to authenticated;
grant select, insert, update on table public.customers to authenticated;
grant select, insert, update on table public.sales to authenticated;
grant select, insert, update on table public.payments to authenticated;
grant select on table public.change_history to authenticated;

grant select on table public.sales_with_balance to authenticated;
grant select on table public.customers_with_summary to authenticated;

-- Keep future tables created in public usable by signed-in users.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant select on sequences to authenticated;
