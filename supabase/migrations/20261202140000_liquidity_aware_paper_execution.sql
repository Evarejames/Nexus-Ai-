-- Liquidity-aware paper execution model. Pool liquidity is a proxy, not a firm quote.
create or replace function public.paper_estimated_slippage_bps(p_notional_usd numeric,p_liquidity_usd numeric)
returns integer language plpgsql immutable security invoker set search_path = ''
as $$
begin
  if p_notional_usd is null or p_notional_usd <= 0 then raise exception 'Order notional must be positive'; end if;
  if p_liquidity_usd is null or p_liquidity_usd <= 0 then raise exception 'Positive pool liquidity is required for execution simulation'; end if;
  if p_notional_usd > p_liquidity_usd * 0.01 then raise exception 'Order exceeds 1 percent of reported pool liquidity'; end if;
  return least(500, ceil(30 + 5000 * p_notional_usd / p_liquidity_usd)::integer);
end;
$$;
revoke all on function public.paper_estimated_slippage_bps(numeric,numeric) from public, anon;
grant execute on function public.paper_estimated_slippage_bps(numeric,numeric) to authenticated;

create or replace function public.paper_open_position(p_mint_address text,p_notional_usd numeric,p_stop_loss_price_usd numeric,p_take_profit_price_usd numeric)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_account public.paper_accounts%rowtype;
  v_snapshot public.market_snapshots%rowtype;
  v_position_id uuid; v_order_id uuid;
  v_price numeric; v_fill numeric; v_qty numeric; v_fee numeric;
  v_equity numeric; v_token_exposure numeric; v_open_count integer; v_risk numeric;
  v_entry_slippage_bps integer; v_exit_slippage_bps integer;
  v_stop_exit_fill numeric; v_stop_exit_proceeds numeric; v_stop_exit_fee numeric; v_stop_notional numeric;
  v_today date := (now() at time zone 'utc')::date;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_mint_address is null or length(trim(p_mint_address)) < 32 then raise exception 'Invalid Solana mint address'; end if;
  if p_notional_usd is null or p_notional_usd <= 0 then raise exception 'Notional must be positive'; end if;
  select * into v_account from public.paper_accounts where user_id=v_user_id for update;
  if not found then raise exception 'Paper account not found'; end if;
  if v_account.daily_reset_at < v_today then
    update public.paper_accounts set daily_realized_pnl_usd=0,daily_reset_at=v_today where user_id=v_user_id returning * into v_account;
  end if;
  if v_account.daily_realized_pnl_usd <= -(v_account.starting_balance_usd*0.02) then raise exception 'Daily loss limit reached'; end if;
  select * into v_snapshot from public.market_snapshots
  where mint_address=p_mint_address and observed_at >= now()-interval '60 seconds' and price_usd>0
  order by observed_at desc limit 1;
  if not found then raise exception 'No market quote fresher than 60 seconds'; end if;
  if v_snapshot.liquidity_usd is null or v_snapshot.liquidity_usd<=0 then raise exception 'Pool liquidity is missing; execution simulation blocked'; end if;
  v_entry_slippage_bps:=public.paper_estimated_slippage_bps(p_notional_usd,v_snapshot.liquidity_usd);
  v_price:=v_snapshot.price_usd;
  v_fill:=v_price*(1+v_entry_slippage_bps::numeric/10000);
  v_qty:=p_notional_usd/v_fill;
  v_fee:=p_notional_usd*0.001;
  if p_stop_loss_price_usd is null or p_take_profit_price_usd is null or p_stop_loss_price_usd<=0 or p_stop_loss_price_usd>=v_fill or p_take_profit_price_usd<=v_fill then
    raise exception 'Stop-loss must be below entry and take-profit above entry';
  end if;
  select count(*) into v_open_count from public.paper_positions where user_id=v_user_id and status='OPEN';
  if v_open_count>=2 then raise exception 'Maximum two open positions allowed'; end if;
  select coalesce(sum(p.quantity*coalesce((select ms.price_usd from public.market_snapshots ms where ms.mint_address=p.mint_address and ms.price_usd>0 order by ms.observed_at desc limit 1),p.average_entry_price_usd)),0)
  into v_equity from public.paper_positions p where p.user_id=v_user_id and p.status='OPEN';
  v_equity:=v_account.cash_balance_usd+v_equity;
  if v_equity<=0 then raise exception 'Account equity is not positive'; end if;
  select coalesce(sum(p.quantity*coalesce((select ms.price_usd from public.market_snapshots ms where ms.mint_address=p.mint_address and ms.price_usd>0 order by ms.observed_at desc limit 1),p.average_entry_price_usd)),0)
  into v_token_exposure from public.paper_positions p where p.user_id=v_user_id and p.status='OPEN' and p.mint_address=p_mint_address;
  v_stop_notional:=v_qty*p_stop_loss_price_usd;
  v_exit_slippage_bps:=public.paper_estimated_slippage_bps(v_stop_notional,v_snapshot.liquidity_usd);
  v_stop_exit_fill:=p_stop_loss_price_usd*(1-v_exit_slippage_bps::numeric/10000);
  v_stop_exit_proceeds:=v_qty*v_stop_exit_fill;
  v_stop_exit_fee:=v_stop_exit_proceeds*0.001;
  v_risk:=(v_fill-v_stop_exit_fill)*v_qty+v_fee+v_stop_exit_fee;
  if v_risk>v_equity*0.005 then raise exception 'Trade exceeds 0.5 percent risk budget including estimated exit costs'; end if;
  if v_token_exposure+p_notional_usd>v_equity*0.10 then raise exception 'Token exposure would exceed 10 percent of equity'; end if;
  if p_notional_usd+v_fee>v_account.cash_balance_usd then raise exception 'Insufficient virtual cash balance'; end if;
  insert into public.paper_orders(user_id,mint_address,side,order_type,quantity,reference_price_usd,simulated_fill_price_usd,estimated_fee_usd,estimated_slippage_bps,status,quote_observed_at)
  values(v_user_id,p_mint_address,'BUY','MARKET',v_qty,v_price,v_fill,v_fee,v_entry_slippage_bps,'FILLED',v_snapshot.observed_at) returning id into v_order_id;
  insert into public.paper_positions(user_id,mint_address,quantity,average_entry_price_usd,status,stop_loss_price_usd,take_profit_price_usd,entry_fee_usd,entry_slippage_bps,notional_usd)
  values(v_user_id,p_mint_address,v_qty,v_fill,'OPEN',p_stop_loss_price_usd,p_take_profit_price_usd,v_fee,v_entry_slippage_bps,p_notional_usd) returning id into v_position_id;
  update public.paper_accounts set cash_balance_usd=cash_balance_usd-p_notional_usd-v_fee,updated_at=now() where user_id=v_user_id;
  insert into public.trade_events(user_id,order_id,position_id,event_type,details)
  values(v_user_id,v_order_id,v_position_id,'PAPER_BUY_FILLED',jsonb_build_object(
    'mint_address',p_mint_address,'reference_price',v_price,'fill_price',v_fill,'quantity',v_qty,'fee_usd',v_fee,
    'entry_slippage_bps',v_entry_slippage_bps,'estimated_stop_exit_slippage_bps',v_exit_slippage_bps,
    'estimated_stop_exit_fee_usd',v_stop_exit_fee,'stop_loss',p_stop_loss_price_usd,'take_profit',p_take_profit_price_usd,
    'risk_usd',v_risk,'cost_model','pool_liquidity_proxy_v1'));
  return jsonb_build_object('order_id',v_order_id,'position_id',v_position_id,'quantity',v_qty,
    'reference_price_usd',v_price,'fill_price_usd',v_fill,'fee_usd',v_fee,
    'entry_slippage_bps',v_entry_slippage_bps,'estimated_stop_exit_slippage_bps',v_exit_slippage_bps,
    'estimated_stop_exit_fee_usd',v_stop_exit_fee,'risk_usd',v_risk,'cost_model','pool_liquidity_proxy_v1','status','FILLED');
end;
$$;

create or replace function public.paper_close_position(p_position_id uuid)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  v_user_id uuid:=auth.uid(); v_account public.paper_accounts%rowtype; v_position public.paper_positions%rowtype;
  v_snapshot public.market_snapshots%rowtype; v_order_id uuid; v_fill numeric; v_gross_pnl numeric;
  v_exit_fee numeric; v_net_pnl numeric; v_proceeds numeric; v_exit_slippage_bps integer;
  v_today date:=(now() at time zone 'utc')::date;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_account from public.paper_accounts where user_id=v_user_id for update;
  if not found then raise exception 'Paper account not found'; end if;
  select * into v_position from public.paper_positions where id=p_position_id and user_id=v_user_id and status='OPEN' for update;
  if not found then raise exception 'Open position not found'; end if;
  select * into v_snapshot from public.market_snapshots
  where mint_address=v_position.mint_address and observed_at>=now()-interval '60 seconds' and price_usd>0
  order by observed_at desc limit 1;
  if not found then raise exception 'No market quote fresher than 60 seconds'; end if;
  v_proceeds:=v_position.quantity*v_snapshot.price_usd;
  v_exit_slippage_bps:=public.paper_estimated_slippage_bps(v_proceeds,v_snapshot.liquidity_usd);
  v_fill:=v_snapshot.price_usd*(1-v_exit_slippage_bps::numeric/10000);
  v_proceeds:=v_position.quantity*v_fill;
  v_exit_fee:=v_proceeds*0.001;
  v_gross_pnl:=(v_fill-v_position.average_entry_price_usd)*v_position.quantity;
  v_net_pnl:=v_gross_pnl-v_position.entry_fee_usd-v_exit_fee;
  insert into public.paper_orders(user_id,mint_address,side,order_type,quantity,reference_price_usd,simulated_fill_price_usd,estimated_fee_usd,estimated_slippage_bps,status,quote_observed_at)
  values(v_user_id,v_position.mint_address,'SELL','MARKET',v_position.quantity,v_snapshot.price_usd,v_fill,v_exit_fee,v_exit_slippage_bps,'FILLED',v_snapshot.observed_at)
  returning id into v_order_id;
  update public.paper_positions set status='CLOSED',closed_at=now(),updated_at=now(),realized_pnl_usd=v_net_pnl where id=v_position.id;
  update public.paper_accounts set cash_balance_usd=cash_balance_usd+v_proceeds-v_exit_fee,
    realized_pnl_usd=realized_pnl_usd+v_net_pnl,
    daily_realized_pnl_usd=(case when daily_reset_at<v_today then 0 else daily_realized_pnl_usd end)+v_net_pnl,
    daily_reset_at=v_today,updated_at=now() where user_id=v_user_id;
  insert into public.trade_events(user_id,order_id,position_id,event_type,details)
  values(v_user_id,v_order_id,v_position.id,'PAPER_SELL_FILLED',jsonb_build_object(
    'reference_price',v_snapshot.price_usd,'fill_price',v_fill,'quantity',v_position.quantity,
    'exit_fee_usd',v_exit_fee,'entry_fee_usd',v_position.entry_fee_usd,'realized_pnl_usd',v_net_pnl,
    'exit_slippage_bps',v_exit_slippage_bps,'cost_model','pool_liquidity_proxy_v1'));
  return jsonb_build_object('order_id',v_order_id,'position_id',v_position.id,'fill_price_usd',v_fill,
    'exit_fee_usd',v_exit_fee,'exit_slippage_bps',v_exit_slippage_bps,
    'realized_pnl_usd',v_net_pnl,'cost_model','pool_liquidity_proxy_v1','status','CLOSED');
end;
$$;
revoke all on function public.paper_open_position(text,numeric,numeric,numeric) from public,anon;
revoke all on function public.paper_close_position(uuid) from public,anon;
grant execute on function public.paper_open_position(text,numeric,numeric,numeric) to authenticated;
grant execute on function public.paper_close_position(uuid) to authenticated;