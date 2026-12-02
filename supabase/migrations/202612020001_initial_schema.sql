-- NEXUS AI initial Supabase schema.
-- Apply through the Supabase SQL editor after creating a project.
-- User-owned records are protected by RLS. Never expose service-role keys in the app.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tokens (
  mint_address text primary key,
  symbol text,
  name text,
  decimals integer check (decimals between 0 and 18),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.market_snapshots (
  id uuid primary key default gen_random_uuid(),
  mint_address text not null references public.tokens(mint_address) on delete cascade,
  provider text not null,
  observed_at timestamptz not null,
  price_usd numeric(30, 12) check (price_usd is null or price_usd >= 0),
  liquidity_usd numeric(24, 2) check (liquidity_usd is null or liquidity_usd >= 0),
  volume_24h_usd numeric(24, 2) check (volume_24h_usd is null or volume_24h_usd >= 0),
  market_cap_usd numeric(24, 2) check (market_cap_usd is null or market_cap_usd >= 0),
  raw_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists market_snapshots_mint_observed_idx
  on public.market_snapshots (mint_address, observed_at desc);

create table if not exists public.risk_assessments (
  id uuid primary key default gen_random_uuid(),
  mint_address text not null references public.tokens(mint_address) on delete cascade,
  snapshot_id uuid references public.market_snapshots(id) on delete set null,
  ruleset_version text not null,
  status text not null check (status in ('BLOCKED', 'REVIEW', 'PASS')),
  score integer not null check (score between 0 and 100),
  reasons jsonb not null default '[]'::jsonb,
  warnings jsonb not null default '[]'::jsonb,
  assessed_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists risk_assessments_mint_assessed_idx
  on public.risk_assessments (mint_address, assessed_at desc);

create table if not exists public.strategy_versions (
  id uuid primary key default gen_random_uuid(),
  strategy_key text not null,
  version text not null,
  configuration jsonb not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  unique (strategy_key, version)
);

create table if not exists public.signals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mint_address text not null references public.tokens(mint_address),
  snapshot_id uuid references public.market_snapshots(id) on delete set null,
  risk_assessment_id uuid references public.risk_assessments(id) on delete set null,
  strategy_version_id uuid references public.strategy_versions(id) on delete set null,
  signal_type text not null check (signal_type in ('WATCH', 'BUY', 'SELL', 'REJECT')),
  score integer not null check (score between 0 and 100),
  confidence numeric(5, 2) check (confidence between 0 and 100),
  entry_reference_usd numeric(30, 12) check (entry_reference_usd is null or entry_reference_usd > 0),
  stop_loss_usd numeric(30, 12) check (stop_loss_usd is null or stop_loss_usd > 0),
  take_profit_usd numeric(30, 12) check (take_profit_usd is null or take_profit_usd > 0),
  risk_status text not null check (risk_status in ('BLOCKED', 'REVIEW', 'PASS')),
  rejection_reasons jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists signals_user_created_idx on public.signals (user_id, created_at desc);

create table if not exists public.paper_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  signal_id uuid references public.signals(id) on delete set null,
  mint_address text not null references public.tokens(mint_address),
  side text not null check (side in ('BUY', 'SELL')),
  order_type text not null default 'MARKET' check (order_type in ('MARKET', 'LIMIT')),
  quantity numeric(30, 12) not null check (quantity > 0),
  reference_price_usd numeric(30, 12) not null check (reference_price_usd > 0),
  simulated_fill_price_usd numeric(30, 12) check (simulated_fill_price_usd is null or simulated_fill_price_usd > 0),
  estimated_fee_usd numeric(24, 8) not null default 0 check (estimated_fee_usd >= 0),
  estimated_slippage_bps integer not null default 0 check (estimated_slippage_bps between 0 and 10000),
  status text not null default 'PENDING' check (status in ('PENDING', 'FILLED', 'CANCELLED', 'REJECTED')),
  quote_observed_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists paper_orders_user_created_idx on public.paper_orders (user_id, created_at desc);

create table if not exists public.paper_positions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mint_address text not null references public.tokens(mint_address),
  quantity numeric(30, 12) not null default 0 check (quantity >= 0),
  average_entry_price_usd numeric(30, 12) check (average_entry_price_usd is null or average_entry_price_usd > 0),
  realized_pnl_usd numeric(24, 8) not null default 0,
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  updated_at timestamptz not null default now()
);

create index if not exists paper_positions_user_status_idx on public.paper_positions (user_id, status);

create table if not exists public.trade_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.paper_orders(id) on delete set null,
  position_id uuid references public.paper_positions(id) on delete set null,
  event_type text not null check (event_type in ('ORDER_CREATED', 'ORDER_FILLED', 'ORDER_CANCELLED', 'POSITION_OPENED', 'POSITION_UPDATED', 'POSITION_CLOSED')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists trade_events_user_created_idx on public.trade_events (user_id, created_at desc);

create table if not exists public.portfolio_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  virtual_balance_usd numeric(24, 8) not null check (virtual_balance_usd >= 0),
  equity_usd numeric(24, 8) not null check (equity_usd >= 0),
  realized_pnl_usd numeric(24, 8) not null,
  unrealized_pnl_usd numeric(24, 8) not null,
  captured_at timestamptz not null default now()
);

create index if not exists portfolio_snapshots_user_captured_idx
  on public.portfolio_snapshots (user_id, captured_at desc);

-- Enable RLS on every table exposed through the public API.
alter table public.profiles enable row level security;
alter table public.tokens enable row level security;
alter table public.market_snapshots enable row level security;
alter table public.risk_assessments enable row level security;
alter table public.strategy_versions enable row level security;
alter table public.signals enable row level security;
alter table public.paper_orders enable row level security;
alter table public.paper_positions enable row level security;
alter table public.trade_events enable row level security;
alter table public.portfolio_snapshots enable row level security;

-- Profiles: a user can only access their own profile.
create policy "profiles_select_own" on public.profiles for select to authenticated using (auth.uid() = id);
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "profiles_update_own" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Market reference data is readable by authenticated users; only trusted backend roles write it.
create policy "tokens_read_authenticated" on public.tokens for select to authenticated using (true);
create policy "snapshots_read_authenticated" on public.market_snapshots for select to authenticated using (true);
create policy "risk_assessments_read_authenticated" on public.risk_assessments for select to authenticated using (true);
create policy "strategy_versions_read_authenticated" on public.strategy_versions for select to authenticated using (true);

-- User-owned trading data.
create policy "signals_select_own" on public.signals for select to authenticated using (auth.uid() = user_id);
create policy "signals_insert_own" on public.signals for insert to authenticated with check (auth.uid() = user_id);
create policy "paper_orders_select_own" on public.paper_orders for select to authenticated using (auth.uid() = user_id);
create policy "paper_orders_insert_own" on public.paper_orders for insert to authenticated with check (auth.uid() = user_id);
create policy "paper_positions_select_own" on public.paper_positions for select to authenticated using (auth.uid() = user_id);
create policy "paper_positions_insert_own" on public.paper_positions for insert to authenticated with check (auth.uid() = user_id);
create policy "paper_positions_update_own" on public.paper_positions for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "trade_events_select_own" on public.trade_events for select to authenticated using (auth.uid() = user_id);
create policy "trade_events_insert_own" on public.trade_events for insert to authenticated with check (auth.uid() = user_id);
create policy "portfolio_snapshots_select_own" on public.portfolio_snapshots for select to authenticated using (auth.uid() = user_id);
create policy "portfolio_snapshots_insert_own" on public.portfolio_snapshots for insert to authenticated with check (auth.uid() = user_id);

-- Deliberately no client write policies for global market data, risk results, or strategy definitions.
