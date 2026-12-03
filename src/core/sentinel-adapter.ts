import type { RiskEvidence } from "./signal-engine";

function nullableBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}
function concentration(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) return null;
  return value;
}

/**
 * Converts the partial token-sentinel response into the signal engine's risk
 * contract. Unknown LP and sellability evidence deliberately remains null.
 * Token-account concentration is never relabelled as unique-holder concentration.
 */
export function adaptSentinelEvidence(payload: unknown): RiskEvidence {
  if (typeof payload !== "object" || payload === null) {
    return {
      mintAuthorityRevoked: null,
      freezeAuthorityRevoked: null,
      liquidityLockedOrBurned: null,
      top10TokenAccountConcentrationPct: null,
      honeypotDetected: null,
      checkedAt: null
    };
  }

  const value = payload as Record<string, unknown>;
  const checkedAt = typeof value.checkedAt === "string" &&
    Number.isFinite(Date.parse(value.checkedAt)) &&
    Date.parse(value.checkedAt) <= Date.now()
      ? value.checkedAt
      : null;

  return {
    mintAuthorityRevoked: nullableBoolean(value.mintAuthorityRevoked),
    freezeAuthorityRevoked: nullableBoolean(value.freezeAuthorityRevoked),
    liquidityLockedOrBurned: nullableBoolean(value.liquidityLockedOrBurned),
    top10TokenAccountConcentrationPct: concentration(value.top10TokenAccountConcentrationPct),
    honeypotDetected: nullableBoolean(value.honeypotDetected),
    checkedAt
  };
}
