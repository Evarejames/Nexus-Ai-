alter table public.risk_assessments
  add column user_id uuid references auth.users(id) on delete cascade,
  add column evidence jsonb not null default '{}'::jsonb;
alter table public.risk_assessments alter column user_id set not null;
drop policy if exists risk_assessments_read_authenticated on public.risk_assessments;
create policy risk_assessments_read_own on public.risk_assessments
 for select to authenticated using ((select auth.uid()) = user_id);
alter table public.risk_assessments enable row level security;
alter table public.risk_assessments force row level security;
revoke all on public.risk_assessments from anon, authenticated;
grant select on public.risk_assessments to authenticated;
create index if not exists risk_assessments_user_created_idx on public.risk_assessments(user_id,created_at desc);