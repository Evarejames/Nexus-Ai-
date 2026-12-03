import type { NormalizedMarketSnapshot } from "./market-data";

export type RiskEvidence = {
  mintAuthorityRevoked: boolean | null;
  freezeAuthorityRevoked: boolean | null;
  liquidityLockedOrBurned: boolean | null;
  top10TokenAccountConcentrationPct: number | null;
  honeypotDetected: boolean | null;
  checkedAt: string | null;
};
export type SignalStatus = "REJECT" | "WATCH" | "PAPER_ELIGIBLE";
export type SignalReason = "invalid_price" | "stale_market_data" | "missing_market_metrics" | "insufficient_liquidity" | "insufficient_volume" | "extreme_short_term_move" | "risk_evidence_missing" | "mint_authority_not_revoked" | "freeze_authority_not_revoked" | "liquidity_not_secured" | "high_token_account_concentration" | "honeypot_or_sell_restriction_detected" | "risk_evidence_stale";
export interface SignalAssessment { status: SignalStatus; score: number; reasons: SignalReason[]; observedAt: string; expiresAt: string; metrics: { liquidityUsd: number | null; volume24hUsd: number | null; volumeToLiquidity: number | null; priceChange24hPct: number | null }; disclaimer: string; }
export interface SignalConfig { maxSnapshotAgeMs: number; maxRiskEvidenceAgeMs: number; minimumLiquidityUsd: number; minimumVolume24hUsd: number; maximum24hPriceChangePct: number; maximumTop10TokenAccountConcentrationPct: number; paperEligibilityScore: number; }
export const DEFAULT_SIGNAL_CONFIG: SignalConfig = { maxSnapshotAgeMs: 90000, maxRiskEvidenceAgeMs: 900000, minimumLiquidityUsd: 10000, minimumVolume24hUsd: 5000, maximum24hPriceChangePct: 100, maximumTop10TokenAccountConcentrationPct: 50, paperEligibilityScore: 65 };
function ageMs(timestamp: string, now: Date): number | null { const parsed = Date.parse(timestamp); if (!Number.isFinite(parsed) || parsed > now.getTime()) return null; return now.getTime() - parsed; }
function clamp(value: number, min: number, max: number): number { return Math.min(max, Math.max(min, value)); }

/** Deterministic research gate. It never places orders or treats missing evidence as safe. */
export function assessTokenSignal(snapshot: NormalizedMarketSnapshot, risk: RiskEvidence, now = new Date(), config: SignalConfig = DEFAULT_SIGNAL_CONFIG): SignalAssessment {
  const reasons: SignalReason[] = [];
  const snapshotAge = ageMs(snapshot.observedAt, now);
  if (!(snapshot.priceUsd > 0) || !Number.isFinite(snapshot.priceUsd)) reasons.push("invalid_price");
  if (snapshotAge === null || snapshotAge > config.maxSnapshotAgeMs) reasons.push("stale_market_data");
  const liquidity = snapshot.liquidityUsd, volume = snapshot.volume24hUsd, change = snapshot.priceChange24hPct;
  if (liquidity === null || volume === null || change === null || !Number.isFinite(liquidity) || !Number.isFinite(volume) || !Number.isFinite(change)) reasons.push("missing_market_metrics");
  if (liquidity !== null && liquidity < config.minimumLiquidityUsd) reasons.push("insufficient_liquidity");
  if (volume !== null && volume < config.minimumVolume24hUsd) reasons.push("insufficient_volume");
  if (change !== null && change > config.maximum24hPriceChangePct) reasons.push("extreme_short_term_move");
  const riskAge = risk.checkedAt ? ageMs(risk.checkedAt, now) : null;
  const riskValues = [risk.mintAuthorityRevoked, risk.freezeAuthorityRevoked, risk.liquidityLockedOrBurned, risk.top10TokenAccountConcentrationPct, risk.honeypotDetected];
  if (riskValues.some((value) => value === null) || riskAge === null) reasons.push("risk_evidence_missing");
  else if (riskAge > config.maxRiskEvidenceAgeMs) reasons.push("risk_evidence_stale");
  else {
    if (risk.mintAuthorityRevoked === false) reasons.push("mint_authority_not_revoked");
    if (risk.freezeAuthorityRevoked === false) reasons.push("freeze_authority_not_revoked");
    if (risk.liquidityLockedOrBurned === false) reasons.push("liquidity_not_secured");
    if (risk.top10TokenAccountConcentrationPct !== null && risk.top10TokenAccountConcentrationPct > config.maximumTop10TokenAccountConcentrationPct) reasons.push("high_token_account_concentration");
    if (risk.honeypotDetected === true) reasons.push("honeypot_or_sell_restriction_detected");
  }
  const volumeToLiquidity = liquidity !== null && liquidity > 0 && volume !== null ? volume / liquidity : null;
  // Transparent heuristic, not a trained model or profitability estimate.
  const score = Math.round(clamp((liquidity === null ? 0 : clamp(liquidity / 50000 * 30, 0, 30)) + (volumeToLiquidity === null ? 0 : clamp(volumeToLiquidity * 20, 0, 20)) + (change === null ? 0 : clamp(change / 20 * 20, 0, 20)) + (snapshot.missingFields.length === 0 ? 10 : 0) + (snapshotAge !== null && snapshotAge <= config.maxSnapshotAgeMs ? 20 : 0), 0, 100));
  const hardReject: SignalReason[] = ["invalid_price","stale_market_data","insufficient_liquidity","insufficient_volume","extreme_short_term_move","mint_authority_not_revoked","freeze_authority_not_revoked","liquidity_not_secured","high_token_account_concentration","honeypot_or_sell_restriction_detected","risk_evidence_stale"];
  const status: SignalStatus = reasons.some((reason) => hardReject.includes(reason)) ? "REJECT" : reasons.length > 0 || score < config.paperEligibilityScore ? "WATCH" : "PAPER_ELIGIBLE";
  return { status, score, reasons, observedAt: snapshot.observedAt, expiresAt: new Date(now.getTime() + config.maxSnapshotAgeMs).toISOString(), metrics: { liquidityUsd: liquidity, volume24hUsd: volume, volumeToLiquidity, priceChange24hPct: change }, disclaimer: "Heuristic research signal only. Not financial advice, not a prediction, and never authorization for live execution." };
}