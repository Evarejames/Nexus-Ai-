# Paper trading execution (MVP)

The database migration `20261202120000_paper_trading_execution_engine.sql` adds authenticated RPCs:

- `paper_open_position(p_mint_address, p_notional_usd, p_stop_loss_price_usd, p_take_profit_price_usd)`
- `paper_close_position(p_position_id)`

The follow-up migration `20261202140000_liquidity_aware_paper_execution.sql` adds a liquidity-sensitive cost model. All execution writes remain atomic in Postgres. RPCs run as the caller (`SECURITY INVOKER`), require `auth.uid()`, and direct client writes to trading tables remain revoked.

## Current execution model

- A market quote must be no older than 60 seconds.
- Positive reported pool liquidity is mandatory.
- Estimated adverse slippage is `30 bps + 5,000 × (order notional / reported pool liquidity)`, rounded up, capped at 500 bps.
- Orders above 1% of reported pool liquidity are rejected.
- The same model is applied to entry and exit. The stop-risk estimate includes estimated adverse exit slippage and the exit fee, in addition to entry costs.
- Fee assumption remains 10 bps per side.
- At most two open positions.
- Maximum 0.5% of estimated equity at the configured stop, including estimated entry and exit costs.
- Maximum 10% of estimated equity exposure to one token.
- New orders are blocked after the 2% daily realised-loss limit is reached.
- Orders are full-size market-style simulations; partial fills and partial closes are not implemented.

## Model limitations

This is deliberately a conservative first-pass proxy, not a DEX quote simulator. Reported liquidity is pool-level and does not reveal executable bid/ask depth, pool reserves, routing, price impact across multiple hops, priority fees, MEV, failed transactions, or rapid liquidity withdrawal. The formula must not be described as measured slippage or a guaranteed fill. It may reject trades when liquidity is missing or the order is larger than 1% of the reported pool.

Fees are still a fixed 10 bps assumption, not a venue-specific fee schedule. Calibrate both fee and impact assumptions against licensed venue/quote data before using results for performance claims or commercialization.

## Stops and targets

The database migration `20261202150000_paper_exit_monitoring_rpc.sql` adds an authenticated, user-scoped `process_paper_exits()` RPC. The mobile Portfolio screen invokes it after refreshing open-position market snapshots, every 30 seconds while the app is active and when it returns to the foreground.

- A stop triggers when the latest fresh quote is at or below the stop; a target triggers when it is at or above the target.
- The simulated sell fills at the latest available quote less modeled adverse slippage. A gap through a stop or target does **not** receive the stored trigger price.
- Quotes older than 60 seconds are skipped. Missing liquidity or a failed execution guard blocks the simulated close rather than fabricating a fill.
- The monitor and close RPC lock the account before the position, recheck status and trigger condition, and write the close reason to the trade event. This consistent lock order reduces manual-close/monitor deadlock risk.
- This is **foreground-only monitoring**. It does not run when the app is closed, suspended, or offline. No background scheduler/worker is configured.
- The pool-liquidity slippage proxy remains an approximation, not a DEX executable quote.

A real authenticated account and synthetic gap/stale-quote/duplicate-close integration tests are still required before treating the monitor as production-reliable.

## Remaining limitations

- RPCs consume persisted `market_snapshots`; they do not independently fetch a quote.
- The mobile interface is not yet wired to the open/close RPCs.
- A real authenticated signup and end-to-end order test is still required.
- The project is paper-only. Do not connect wallet signing, deposits, or live order routing.
