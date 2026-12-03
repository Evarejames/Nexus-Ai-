# NEXUS AI agent architecture — first implementation slice

## Repository reality
The repository is currently a TypeScript MVP foundation, not a complete Expo application. It contains a DexScreener market-snapshot Edge Function and market-data normalization. The endpoint does not assess token safety or authorize trades.

## Agent responsibilities
| Agent | Responsibility | Authority |
|---|---|---|
| SCOUT | Discover candidate tokens from market feeds | Discovery only |
| ANALYST | Measure fresh market metrics | Measurement only |
| SENTINEL | Evaluate independently verified on-chain risk evidence | Can veto |
| STRATEGIST | Produce explainable deterministic scores | Paper recommendation only |
| EXECUTOR | Create simulated orders and fills | Paper-only |
| PORTFOLIO | Track exposure, positions and P&L limits | Can block paper orders |

## Implemented in this change
The deterministic signal gate rejects stale data, invalid prices, insufficient liquidity or volume, extreme 24-hour moves, failed authority/liquidity checks, excessive top-holder concentration, detected honeypots and stale risk evidence. Unknown safety evidence produces WATCH, never a safe classification. Scores are transparent heuristics, not trained predictions.

## Not implemented yet
- On-chain authority, holder, LP-lock and sellability evidence provider.
- Token discovery scheduler and agent orchestration.
- Persistent paper-order, fill, position and portfolio ledger.
- Replay/backtest harness and forward paper-trading metrics.
- Expo mobile screens and alerts.

## Safety boundary
No seed phrases, private keys, wallet signing, leverage or live transactions. PAPER_ELIGIBLE requires fresh, independently sourced evidence for every required risk field. A score is not a profitability guarantee.