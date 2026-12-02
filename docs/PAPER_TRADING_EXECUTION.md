# Paper trading execution (MVP)

The database migration `20261202120000_paper_trading_execution_engine.sql` adds two authenticated RPCs:

- `paper_open_position(p_mint_address, p_notional_usd, p_stop_loss_price_usd, p_take_profit_price_usd)`
- `paper_close_position(p_position_id)`

Both run as the calling database role, require `auth.uid()`, lock the caller's paper account, and write order, position, account and trade-event changes in one transaction. Direct client writes to trading tables remain revoked.

## Execution assumptions

- Market quote must be no older than 60 seconds.
- Buy fill assumes 30 bps adverse slippage; sell fill assumes 30 bps adverse slippage.
- Fee assumption is 10 bps on each side.
- At most two open positions.
- Maximum 0.5% of current estimated equity at the configured stop, including entry fee.
- Maximum 10% of estimated equity exposure to one token.
- New orders are blocked after the 2% daily realised-loss limit is reached.
- Orders are full-size market-style simulations; partial fills and partial closes are not implemented.

These are simulation assumptions, not broker quotes or evidence of profitability. Slippage and fee assumptions need calibration against actual venue data before any performance claims.

## Important limitations

- The RPCs do not independently fetch market data; they consume the latest persisted `market_snapshots` row and reject quotes older than 60 seconds.
- Stop-loss and take-profit prices are stored, but there is no background watcher or automatic trigger execution yet. Closing is manual through the close RPC.
- The mobile UI is not yet wired to these RPCs.
- A real authenticated signup and end-to-end order test is still required. The current Supabase project had no registered users during the last database check.
- This system is paper-only. It must not be connected to wallet signing or live order routing.
