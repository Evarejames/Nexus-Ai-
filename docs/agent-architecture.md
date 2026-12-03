# NEXUS AI agent architecture — implementation slice

## Repository reality
The repository is a TypeScript MVP foundation, not yet a complete Expo application. Market discovery uses DexScreener. Discovery candidates remain WATCH because token age and full risk evidence are not yet available.

## Agent responsibilities
| Agent | Responsibility | Authority |
|---|---|---|
| SCOUT | Discover candidate tokens from market feeds | Discovery only |
| ANALYST | Measure fresh market metrics | Measurement only |
| SENTINEL | Evaluate independently verified on-chain risk evidence | Can veto |
| STRATEGIST | Produce explainable deterministic scores | Paper recommendation only |
| EXECUTOR | Create simulated orders and fills | Paper-only |
| PORTFOLIO | Track exposure, positions and P&L limits | Can block paper orders |

## Implemented
- Deterministic signal gate rejects stale data, invalid prices, insufficient liquidity or volume, extreme 24-hour moves, failed authority/liquidity checks, excessive concentration, detected honeypots and stale risk evidence. Unknown safety evidence produces WATCH, never a safe classification.
- Solana token discovery from DexScreener's latest token-profile feed. This is a promoted-profile feed, not a complete or unbiased new-token feed.
- `token-sentinel` Edge Function reads the mint account and checks whether mint and freeze authorities are revoked. It also estimates the share of supply held in the ten largest token accounts using Solana RPC. A conservative adapter maps this response into the signal engine while preserving unavailable fields as null.
- The signal engine stores this as `top10TokenAccountConcentrationPct`, not holder concentration. Multiple token accounts may belong to one wallet, and exchange/custodial accounts can distort the estimate.
- LP lock/burn status and sellability/honeypot status are deliberately returned as unknown. The endpoint does not pretend that mint-account inspection proves either.
- Scores are transparent heuristics, not trained predictions or profitability estimates.\n- A long-only, pure TypeScript paper-execution module sizes positions from a fixed equity-risk budget, applies adverse spread/slippage and entry/exit fees, checks minimum reward-to-risk, limits open positions and total exposure, and supports an in-memory kill switch. It accepts only a non-expired `PAPER_ELIGIBLE` assessment. It does not connect to a broker or sign transactions.

## SENTINEL configuration
Set the Supabase Edge Function secret `SOLANA_RPC_URL` to a trusted Solana mainnet RPC endpoint. Do not commit the URL or provider key to source control. Invoke `token-sentinel` with POST JSON `{"mintAddress":"<SPL mint address>"}`. The current response is partial evidence and is not yet wired into the signal gate; an adapter and independent LP/sellability providers are still required.

## Not implemented yet
- Verified beneficial-holder aggregation and independent LP-lock / sellability checks.
- Independent LP-lock / sellability checks and beneficial-holder aggregation.
- Token discovery scheduler and agent orchestration.
- Persistent paper-order, fill, position and portfolio ledger; current paper positions are in-memory only and are lost when the process restarts.\n- Automated stop/target monitoring, partial fills, order-book depth modelling, and a historical market replay/backtest harness.
- Replay/backtest harness and forward paper-trading metrics.
- Expo mobile screens and alerts.

## Safety boundary
No seed phrases, private keys, wallet signing, leverage or live transactions. PAPER_ELIGIBLE requires fresh, independently sourced evidence for every required risk field. Partial SENTINEL evidence must not promote a candidate beyond WATCH. A score is not a profitability guarantee.
