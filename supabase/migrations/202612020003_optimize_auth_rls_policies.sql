-- Wrap auth.uid() in a scalar subquery so Postgres can evaluate it once per statement.
-- Leave policies already using the recommended form unchanged.

do $$
declare
  p record;
  v_qual text;
  v_check text;
begin
  for p in
    select schemaname, tablename, policyname, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        (coalesce(qual, '') like '%auth.uid()%' and coalesce(qual, '') not ilike '%select auth.uid()%')
        or
        (coalesce(with_check, '') like '%auth.uid()%' and coalesce(with_check, '') not ilike '%select auth.uid()%')
      )
  loop
    v_qual := replace(p.qual, 'auth.uid()', '(select auth.uid())');
    v_check := replace(p.with_check, 'auth.uid()', '(select auth.uid())');

    if p.cmd = 'INSERT' then
      execute format('alter policy %I on %I.%I with check (%s)', p.policyname, p.schemaname, p.tablename, v_check);
    elsif p.cmd = 'UPDATE' then
      execute format('alter policy %I on %I.%I using (%s) with check (%s)', p.policyname, p.schemaname, p.tablename, v_qual, v_check);
    elsif p.cmd in ('SELECT', 'DELETE', 'ALL') then
      execute format('alter policy %I on %I.%I using (%s)', p.policyname, p.schemaname, p.tablename, v_qual);
    end if;
  end loop;
end;
$$;

alter policy paper_accounts_select_own
on public.paper_accounts
using ((select auth.uid()) = user_id);
