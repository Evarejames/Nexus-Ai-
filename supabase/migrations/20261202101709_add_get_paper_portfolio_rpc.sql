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
