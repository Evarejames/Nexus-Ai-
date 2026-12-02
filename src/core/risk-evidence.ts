import type { NormalizedMarketSnapshot } from "./market-data";
import type { Evidence, TokenRiskInput } from "./risk";

/**
 * On-chain checks are deliberately supplied separately from market data.
 * Do not infer these values from a DEX pair response.
 */
export interface TokenSafetyEvidence {
  mintAuthorityRenounced: Evidence<boolean>;
  freezeAuthorityRenounced: Evidence<boolean>;
  top10HolderPct: Evidence<number>;
  lpLockedOrBurned: Evidence<boolean>;
}

/**
 * Convert one market snapshot plus independently verified safety evidence
 * into the risk engine's input. Pair age is intentionally NOT token age.
 */
export function buildTokenRiskInput(
  snapshot: NormalizedMarketSnapshot,
  safety: TokenSafetyEvidence
): TokenRiskInput {
  const observedAt = snapshot.observedAt;

  return {
    mintAuthorityRenounced: safety.mintAuthorityRenounced,
    freezeAuthorityRenounced: safety.freezeAuthorityRenounced,
    liquidityUsd: snapshot.liquidityUsd === null
      ? { status: "unknown", reason: "market provider did not return liquidity" }
      : { status: "known", value: snapshot.liquidityUsd, observedAt },
    volume24hUsd: snapshot.volume24hUsd === null
      ? { status: "unknown", reason: "market provider did not return 24h volume" }
      : { status: "known", value: snapshot.volume24hUsd, observedAt },
    // DexScreener pairCreatedAt measures pair age, not token deployment age.
    tokenAgeMinutes: {
      status: "unknown",
      reason: "token creation time has not been independently verified"
    },
    top10HolderPct: safety.top10HolderPct,
    lpLockedOrBurned: safety.lpLockedOrBurned
  };
}
