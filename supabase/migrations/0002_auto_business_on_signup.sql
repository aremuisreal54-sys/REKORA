-- Ensure every new Supabase Auth user automatically gets an isolated business row on signup.
create or replace function public.handle_new_user_business()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.businesses (owner_id)
  values (new.id)
  on conflict (owner_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_business on auth.users;
create trigger on_auth_user_created_business
  after insert on auth.users
  for each row execute function public.handle_new_user_business();
