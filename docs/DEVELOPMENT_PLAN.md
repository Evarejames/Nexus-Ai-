# NEXUS AI development plan

## Current milestone: foundation

- [x] Confirm working GitHub repository.
- [x] Add project overview and MVP guardrails.
- [x] Add strict TypeScript configuration.
- [x] Add first deterministic token-risk gate and tests.
- [ ] Run tests and typecheck in Codespaces.
- [ ] Inspect the retained legacy ZIP before deciding whether to reuse anything.
- [ ] Generate the Expo Android app in `apps/mobile`.

## Build sequence

### 1. Foundation
Create a reproducible TypeScript workspace and mobile shell. Keep the legacy archive untouched until inspected.

### 2. Market data
Add one provider at a time. Store provider name, observation timestamp, token mint address, and raw/normalized fields. Reject stale or malformed observations.

### 3. Risk and signal engine
Risk rejection rules run before signal scoring. An unknown critical field is not a pass. Strategy thresholds are hypotheses and must be versioned.

### 4. Paper trading
Simulate orders using executable quotes where available. Record quote time, estimated slippage, fees, and fill assumptions. Do not claim simulated fills are guaranteed real fills.

### 5. Validation
Replay historical/recent data and run forward paper trading. Report sample size, win rate, expectancy after costs, max drawdown, skipped signals, and data gaps. Do not enable live execution based only on a few profitable examples.

## Release gates

- Automated tests pass.
- No secrets in Git history or client bundle.
- RLS tests confirm users cannot read or modify another user's records.
- Data freshness and provider failures are visible.
- Risk hard-blocks cannot be overridden by AI or UI.
- Paper-trading results include costs and limitations.
