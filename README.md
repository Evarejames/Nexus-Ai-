# NEXUS AI

Solana-first crypto market intelligence and paper-trading platform.

> **Current stage:** MVP foundation. Paper trading only. No live wallet execution, custody, deposits, leverage, or copy trading.

## Product direction

NEXUS AI is an Android-first application for discovering Solana tokens, evaluating market conditions and token risks, generating explainable research signals, and testing strategies through simulated trades.

The first release is intended for personal use and later commercial SaaS validation.

## MVP scope

1. Solana token discovery and market snapshots.
2. Transparent token-risk checks with explicit rejection reasons.
3. Deterministic momentum/liquidity scoring.
4. AI-generated explanations of measured evidence (AI does not control risk rules).
5. Paper orders, simulated fills, fees, slippage, positions, and portfolio performance.
6. Trade journal and basic alerts.

## Initial technical direction

- Mobile: Expo + React Native + TypeScript.
- Backend: Supabase Auth, PostgreSQL, Edge Functions, and Row Level Security.
- Market data: reputable Solana market-data sources and Solana RPC, with source timestamps and freshness checks.
- AI: explanation and summarisation only; never trusted to authorize a trade.
- Future live execution: a separately reviewed phase requiring explicit user wallet signing. Never collect or store seed phrases or private keys.

## Non-negotiable safety rules

- Paper trading only in the MVP.
- No leverage, grid, martingale, or automatic live execution.
- Missing, stale, or contradictory data must lower confidence or block a signal.
- Risk rejection rules override any model score or AI explanation.
- Simulated results must include estimated fees and slippage and must not be presented as guaranteed executable fills.
- Never commit secrets, API keys, service-role keys, seed phrases, or private keys.

## Repository contents

- `AI_HFT_System.zip` — pre-existing archive retained unchanged pending inspection and a decision about whether any components are reusable.

## Development sequence

1. Inspect and document the existing archive before reusing or replacing anything.
2. Establish the Expo mobile app and typed project structure.
3. Configure Supabase safely, including schema and Row Level Security.
4. Add market-data ingestion and data-quality checks.
5. Implement deterministic risk assessment and signal scoring.
6. Add paper-trading simulation and performance reporting.
7. Validate with historical/replay data and forward paper trading before considering any live-trading work.

## Status

This repository is the working home for NEXUS AI. The initial implementation should remain small, auditable, and usable without an AI service.

## Market snapshot endpoint (MVP)

The Supabase Edge Function at `supabase/functions/market-snapshot/index.ts` fetches a token's pair data from DexScreener and normalizes the most liquid matching Solana pair. It returns the source timestamp and explicitly lists missing metrics.

Deploy after creating a Supabase project and linking this repository:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy market-snapshot
```

The function expects an authenticated Supabase user JWT (keep JWT verification enabled). From the mobile app, call it through the Supabase client:

```ts
const { data, error } = await supabase.functions.invoke("market-snapshot", {
  body: { mintAddress: "SOLANA_TOKEN_MINT_ADDRESS" }
});
```

Do not put a service-role key in the mobile app. The function is a market-data transport layer only: it does not verify holder concentration, mint/freeze authority, LP locks, token safety, or trading eligibility. A successful response is not a trade signal. Provider limits, incomplete pair data, and delayed prices must be handled by the client as unavailable or incomplete data.
