-- Revoke direct client mutations from trading and market tables.
-- Client-side reads are scoped by RLS; trusted server-side functions own writes.

revoke all on table
  public.profiles,
  public.tokens,
  public.market_snapshots,
  public.risk_assessments,
  public.strategy_versions,
  public.signals,
  public.paper_orders,
  public.paper_positions,
  public.trade_events,
  public.portfolio_snapshots,
  public.paper_accounts
from anon, authenticated;

grant select on table
  public.tokens,
  public.market_snapshots,
  public.risk_assessments,
  public.strategy_versions,
  public.signals,
  public.paper_orders,
  public.paper_positions,
  public.trade_events,
  public.portfolio_snapshots,
  public.paper_accounts
to authenticated;

grant select, insert, update on table public.profiles to authenticated;
