/**
 * NEXUS AI deterministic token risk gate.
 *
 * This is a conservative MVP ruleset, not an audit and not a profitability model.
 * Unknown critical data blocks approval. A score can never override a hard block.
 */

export type Evidence<T> =
  | { status: "known"; value: T; observedAt: string }
  | { status: "unknown"; reason: string };

export interface TokenRiskInput {
  mintAuthorityRenounced: Evidence<boolean>;
  freezeAuthorityRenounced: Evidence<boolean>;
  liquidityUsd: Evidence<number>;
  volume24hUsd: Evidence<number>;
  tokenAgeMinutes: Evidence<number>;
  top10HolderPct: Evidence<number>;
  lpLockedOrBurned: Evidence<boolean>;
}

export type RiskStatus = "BLOCKED" | "REVIEW" | "PASS";

export interface RiskAssessment {
  status: RiskStatus;
  score: number;
  reasons: string[];
  warnings: string[];
  evaluatedAt: string;
  rulesetVersion: "0.1.0";
}

const LIMITS = {
  minLiquidityUsd: 25_000,
  minVolume24hUsd: 50_000,
  minTokenAgeMinutes: 30,
  maxTop10HolderPct: 60,
  maxEvidenceAgeMs: 5 * 60 * 1000
} as const;

function read<T>(
  label: string,
  evidence: Evidence<T>,
  nowMs: number,
  blockers: string[],
  warnings: string[]
): T | undefined {
  if (evidence.status === "unknown") {
    blockers.push(`${label}: unavailable (${evidence.reason})`);
    return undefined;
  }

  const observedMs = Date.parse(evidence.observedAt);
  if (!Number.isFinite(observedMs) || observedMs > nowMs || nowMs - observedMs > LIMITS.maxEvidenceAgeMs) {
    blockers.push(`${label}: evidence timestamp is invalid or stale`);
    return undefined;
  }

  return evidence.value;
}

export function assessTokenRisk(input: TokenRiskInput, now = new Date()): RiskAssessment {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const nowMs = now.getTime();

  const mintRenounced = read("Mint authority", input.mintAuthorityRenounced, nowMs, blockers, warnings);
  const freezeRenounced = read("Freeze authority", input.freezeAuthorityRenounced, nowMs, blockers, warnings);
  const liquidity = read("Liquidity", input.liquidityUsd, nowMs, blockers, warnings);
  const volume = read("24h volume", input.volume24hUsd, nowMs, blockers, warnings);
  const age = read("Token age", input.tokenAgeMinutes, nowMs, blockers, warnings);
  const holderPct = read("Top-10 holder concentration", input.top10HolderPct, nowMs, blockers, warnings);
  const lpProtected = read("LP lock/burn status", input.lpLockedOrBurned, nowMs, blockers, warnings);

  if (mintRenounced === false) blockers.push("Mint authority is still active");
  if (freezeRenounced === false) blockers.push("Freeze authority is still active");
  if (lpProtected === false) blockers.push("Liquidity pool is not confirmed locked or burned");

  if (liquidity !== undefined && (!Number.isFinite(liquidity) || liquidity < LIMITS.minLiquidityUsd)) {
    blockers.push(`Liquidity below minimum of $${LIMITS.minLiquidityUsd.toLocaleString("en-US")}`);
  }
  if (volume !== undefined && (!Number.isFinite(volume) || volume < LIMITS.minVolume24hUsd)) {
    blockers.push(`24h volume below minimum of $${LIMITS.minVolume24hUsd.toLocaleString("en-US")}`);
  }
  if (age !== undefined && (!Number.isFinite(age) || age < LIMITS.minTokenAgeMinutes)) {
    blockers.push(`Token is younger than ${LIMITS.minTokenAgeMinutes} minutes`);
  }
  if (holderPct !== undefined && (!Number.isFinite(holderPct) || holderPct < 0 || holderPct > 100)) {
    blockers.push("Top-10 holder concentration data is invalid");
  } else if (holderPct !== undefined && holderPct > LIMITS.maxTop10HolderPct) {
    blockers.push(`Top-10 holders control more than ${LIMITS.maxTop10HolderPct}% of supply`);
  } else if (holderPct !== undefined && holderPct > 40) {
    warnings.push("Top-10 holder concentration is elevated (over 40%)");
  }

  const scoreParts = [
    liquidity === undefined ? 0 : Math.min(25, (liquidity / LIMITS.minLiquidityUsd) * 15),
    volume === undefined ? 0 : Math.min(20, (volume / LIMITS.minVolume24hUsd) * 12),
    age === undefined ? 0 : Math.min(15, (age / LIMITS.minTokenAgeMinutes) * 10),
    holderPct === undefined ? 0 : Math.max(0, 20 * (1 - holderPct / 100)),
    mintRenounced === true && freezeRenounced === true && lpProtected === true ? 20 : 0
  ];
  const score = Math.round(scoreParts.reduce((sum, part) => sum + part, 0));

  const status: RiskStatus = blockers.length > 0 ? "BLOCKED" : warnings.length > 0 ? "REVIEW" : "PASS";

  return {
    status,
    score,
    reasons: blockers,
    warnings,
    evaluatedAt: now.toISOString(),
    rulesetVersion: "0.1.0"
  };
}
