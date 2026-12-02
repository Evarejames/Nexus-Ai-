-- Create a server-seeded virtual paper account for every new auth user.
-- The account table is read-only to clients; mutations will be handled by audited server-side trade functions.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.paper_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  starting_balance_usd numeric(18,8) not null default 100.00,
  cash_balance_usd numeric(18,8) not null default 100.00,
  realized_pnl_usd numeric(18,8) not null default 0,
  daily_realized_pnl_usd numeric(18,8) not null default 0,
  daily_reset_at date not null default (now() at time zone 'utc')::date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint paper_accounts_starting_balance_positive check (starting_balance_usd > 0),
  constraint paper_accounts_cash_nonnegative check (cash_balance_usd >= 0)
);

alter table public.paper_accounts enable row level security;
alter table public.paper_accounts force row level security;

drop policy if exists paper_accounts_select_own on public.paper_accounts;
create policy paper_accounts_select_own
on public.paper_accounts
for select
to authenticated
using ((select auth.uid()) = user_id);

revoke all on public.paper_accounts from anon, authenticated;
grant select on public.paper_accounts to authenticated;

create or replace function private.create_paper_account_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.paper_accounts (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function private.create_paper_account_for_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_paper_account on auth.users;
create trigger on_auth_user_created_paper_account
after insert on auth.users
for each row execute function private.create_paper_account_for_new_user();

insert into public.paper_accounts (user_id)
select id from auth.users
on conflict (user_id) do nothing;

create index if not exists paper_accounts_created_at_idx
on public.paper_accounts (created_at desc);

create or replace function public.get_paper_portfolio()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_account jsonb;
  v_positions jsonb;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select to_jsonb(a)
    into v_account
  from public.paper_accounts as a
  where a.user_id = v_user_id;

  select coalesce(
    jsonb_agg(to_jsonb(p) order by p.opened_at desc),
    '[]'::jsonb
  )
    into v_positions
  from public.paper_positions as p
  where p.user_id = v_user_id
    and p.status = 'OPEN';

  return jsonb_build_object(
    'account', v_account,
    'open_positions', v_positions,
    'as_of', now()
  );
end;
$$;

revoke all on function public.get_paper_portfolio() from public, anon;
grant execute on function public.get_paper_portfolio() to authenticated;
