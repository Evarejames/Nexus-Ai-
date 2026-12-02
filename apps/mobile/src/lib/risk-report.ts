export interface RiskReportMarket {
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  observedAt: string;
}

export interface RiskReportAuthority {
  status: "known" | "unknown";
  value?: boolean;
  observedAt?: string;
}

export interface RiskEvidenceReport {
  status: "BLOCKED" | "REVIEW";
  blockers: string[];
  warnings: string[];
  evaluatedAt: string;
  rulesetVersion: "0.1.0-evidence-preview";
}

export function buildRiskEvidenceReport(
  market: RiskReportMarket | null,
  mintAuthority: RiskReportAuthority | null,
  freezeAuthority: RiskReportAuthority | null,
  top10HolderPct: number | null,
  now = new Date()
): RiskEvidenceReport {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const nowMs = now.getTime();

  if (!market) {
    blockers.push("Live market snapshot has not been loaded");
  } else {
    const observedMs = Date.parse(market.observedAt);
    if (!Number.isFinite(observedMs) || observedMs > nowMs || nowMs - observedMs > 5 * 60 * 1000) {
      blockers.push("Market snapshot timestamp is invalid or older than five minutes");
    }
    if (market.liquidityUsd === null) blockers.push("Liquidity data is unavailable");
    else if (!Number.isFinite(market.liquidityUsd) || market.liquidityUsd < 25_000) blockers.push("Liquidity is below the $25,000 minimum");
    if (market.volume24hUsd === null) blockers.push("24-hour volume data is unavailable");
    else if (!Number.isFinite(market.volume24hUsd) || market.volume24hUsd < 50_000) blockers.push("24-hour volume is below the $50,000 minimum");
  }

  for (const [label, evidence] of [
    ["Mint authority", mintAuthority],
    ["Freeze authority", freezeAuthority]
  ] as const) {
    if (!evidence || evidence.status === "unknown") {
      blockers.push(`${label} status is unknown`);
    } else {
      const observedMs = Date.parse(evidence.observedAt ?? "");
      if (!Number.isFinite(observedMs) || observedMs > nowMs || nowMs - observedMs > 5 * 60 * 1000) {
        blockers.push(`${label} evidence is invalid or stale`);
      }
      if (evidence.value !== true) blockers.push(`${label} is still active`);
    }
  }

  // Pair age is not token creation age; this remains blocked until a separate source verifies it.
  blockers.push("Token creation age has not been independently verified");
  // The current RPC sample cannot establish complete wallet concentration.
  if (top10HolderPct === null) blockers.push("True top-10 wallet concentration is unknown");
  else if (!Number.isFinite(top10HolderPct) || top10HolderPct < 0 || top10HolderPct > 100) blockers.push("Top-10 holder concentration data is invalid");
  else if (top10HolderPct > 60) blockers.push("Top-10 holders control more than 60% of supply");
  else if (top10HolderPct > 40) warnings.push("Top-10 holder concentration is elevated (over 40%)");

  blockers.push("LP lock/burn status has not been verified");

  return {
    status: blockers.length > 0 ? "BLOCKED" : "REVIEW",
    blockers,
    warnings,
    evaluatedAt: now.toISOString(),
    rulesetVersion: "0.1.0-evidence-preview"
  };
}
