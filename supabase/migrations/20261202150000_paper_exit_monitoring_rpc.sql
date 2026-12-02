-- Add user-scoped paper stop-loss / take-profit evaluation.
-- The mobile app invokes this while active; this migration does not create a cron worker.

drop function if exists public.paper_close_position(uuid);

create function public.paper_close_position(
  p_position_id uuid,
  p_close_reason text default 'MANUAL'
)
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_account public.paper_accounts%rowtype;
  v_position public.paper_positions%rowtype;
  v_snapshot public.market_snapshots%rowtype;
  v_order_id uuid;
  v_fill numeric;
  v_gross_pnl numeric;
  v_exit_fee numeric;
  v_net_pnl numeric;
  v_proceeds numeric;
  v_exit_slippage_bps integer;
  v_today date := (now() at time zone 'utc')::date;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_close_reason not in ('MANUAL','STOP_LOSS','TAKE_PROFIT') then
    raise exception 'Invalid close reason';
  end if;

  select * into v_account from public.paper_accounts
  where user_id=v_user_id for update;
  if not found then raise exception 'Paper account not found'; end if;

  select * into v_position from public.paper_positions
  where id=p_position_id and user_id=v_user_id and status='OPEN'
  for update;
  if not found then raise exception 'Open position not found'; end if;

  select * into v_snapshot from public.market_snapshots
  where mint_address=v_position.mint_address
    and observed_at>=now()-interval '60 seconds' and price_usd>0
  order by observed_at desc limit 1;
  if not found then raise exception 'No market quote fresher than 60 seconds'; end if;

  if p_close_reason='STOP_LOSS' and v_snapshot.price_usd>v_position.stop_loss_price_usd then
    raise exception 'Stop-loss condition no longer met at execution quote';
  end if;
  if p_close_reason='TAKE_PROFIT' and v_snapshot.price_usd<v_position.take_profit_price_usd then
    raise exception 'Take-profit condition no longer met at execution quote';
  end if;

  v_proceeds:=v_position.quantity*v_snapshot.price_usd;
  v_exit_slippage_bps:=public.paper_estimated_slippage_bps(v_proceeds,v_snapshot.liquidity_usd);
  v_fill:=v_snapshot.price_usd*(1-v_exit_slippage_bps::numeric/10000);
  v_proceeds:=v_position.quantity*v_fill;
  v_exit_fee:=v_proceeds*0.001;
  v_gross_pnl:=(v_fill-v_position.average_entry_price_usd)*v_position.quantity;
  v_net_pnl:=v_gross_pnl-v_position.entry_fee_usd-v_exit_fee;

  insert into public.paper_orders(
    user_id,mint_address,side,order_type,quantity,reference_price_usd,
    simulated_fill_price_usd,estimated_fee_usd,estimated_slippage_bps,status,quote_observed_at
  )
  values(
    v_user_id,v_position.mint_address,'SELL','MARKET',v_position.quantity,
    v_snapshot.price_usd,v_fill,v_exit_fee,v_exit_slippage_bps,'FILLED',v_snapshot.observed_at
  ) returning id into v_order_id;

  update public.paper_positions
  set status='CLOSED',closed_at=now(),updated_at=now(),realized_pnl_usd=v_net_pnl
  where id=v_position.id and status='OPEN';
  if not found then raise exception 'Position was already closed'; end if;

  update public.paper_accounts
  set cash_balance_usd=cash_balance_usd+v_proceeds-v_exit_fee,
      realized_pnl_usd=realized_pnl_usd+v_net_pnl,
      daily_realized_pnl_usd=(case when daily_reset_at<v_today then 0 else daily_realized_pnl_usd end)+v_net_pnl,
      daily_reset_at=v_today,updated_at=now()
  where user_id=v_user_id;

  insert into public.trade_events(user_id,order_id,position_id,event_type,details)
  values(
    v_user_id,v_order_id,v_position.id,'PAPER_SELL_FILLED',
    jsonb_build_object(
      'close_reason',p_close_reason,'reference_price',v_snapshot.price_usd,
      'fill_price',v_fill,'quantity',v_position.quantity,
      'exit_fee_usd',v_exit_fee,'entry_fee_usd',v_position.entry_fee_usd,
      'realized_pnl_usd',v_net_pnl,'exit_slippage_bps',v_exit_slippage_bps,
      'quote_observed_at',v_snapshot.observed_at,'cost_model','pool_liquidity_proxy_v1'
    )
  );

  return jsonb_build_object(
    'order_id',v_order_id,'position_id',v_position.id,'close_reason',p_close_reason,
    'reference_price_usd',v_snapshot.price_usd,'fill_price_usd',v_fill,
    'exit_fee_usd',v_exit_fee,'exit_slippage_bps',v_exit_slippage_bps,
    'realized_pnl_usd',v_net_pnl,'cost_model','pool_liquidity_proxy_v1','status','CLOSED'
  );
end;
$function$;

revoke all on function public.paper_close_position(uuid,text) from public, anon;
grant execute on function public.paper_close_position(uuid,text) to authenticated, service_role;

create or replace function public.process_paper_exits()
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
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
      order by ms.observed_at desc limit 1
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
      -- Never fabricate a fill when quote, liquidity, or execution checks fail.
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
