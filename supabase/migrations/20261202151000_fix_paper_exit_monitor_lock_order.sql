-- Keep the account -> position lock order consistent with paper_close_position.
create or replace function public.process_paper_exits()
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_account public.paper_accounts%rowtype;
  v_position record;
  v_reason text;
  v_result jsonb;
  v_scanned integer := 0;
  v_triggered integer := 0;
  v_closed integer := 0;
  v_stale integer := 0;
  v_blocked integer := 0;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;

  select * into v_account
  from public.paper_accounts
  where user_id=v_user_id
  for update;
  if not found then raise exception 'Paper account not found'; end if;

  for v_position in
    select p.id,p.stop_loss_price_usd,p.take_profit_price_usd,
           s.price_usd,s.observed_at,s.liquidity_usd
    from public.paper_positions p
    left join lateral (
      select ms.price_usd,ms.observed_at,ms.liquidity_usd
      from public.market_snapshots ms
      where ms.mint_address=p.mint_address
        and ms.observed_at>=now()-interval '60 seconds'
        and ms.price_usd>0
      order by ms.observed_at desc
      limit 1
    ) s on true
    where p.user_id=v_user_id and p.status='OPEN'
    order by p.opened_at,p.id
    for update of p
  loop
    v_scanned:=v_scanned+1;
    if v_position.price_usd is null then
      v_stale:=v_stale+1;
      continue;
    end if;

    v_reason:=null;
    if v_position.stop_loss_price_usd is not null
       and v_position.price_usd<=v_position.stop_loss_price_usd then
      v_reason:='STOP_LOSS';
    elsif v_position.take_profit_price_usd is not null
       and v_position.price_usd>=v_position.take_profit_price_usd then
      v_reason:='TAKE_PROFIT';
    end if;

    if v_reason is null then continue; end if;
    v_triggered:=v_triggered+1;
    begin
      v_result:=public.paper_close_position(v_position.id,v_reason);
      if v_result->>'status'='CLOSED' then
        v_closed:=v_closed+1;
      else
        v_blocked:=v_blocked+1;
      end if;
    exception when others then
      v_blocked:=v_blocked+1;
    end;
  end loop;

  return jsonb_build_object(
    'scanned',v_scanned,'triggered',v_triggered,'closed',v_closed,
    'stale_quote_skipped',v_stale,'triggered_but_blocked',v_blocked,
    'quote_max_age_seconds',60,'fill_model','latest_quote_with_adverse_slippage','status','OK'
  );
end;
$function$;

revoke all on function public.process_paper_exits() from public, anon;
grant execute on function public.process_paper_exits() to authenticated;