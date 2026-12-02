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
        coalesce(qual, '') like '%auth.uid()%'
        or coalesce(with_check, '') like '%auth.uid()%'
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
