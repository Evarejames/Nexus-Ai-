import { describe, expect, it } from "vitest";
import { assessTokenSignal, type RiskEvidence } from "../src/core/signal-engine";
import type { NormalizedMarketSnapshot } from "../src/core/market-data";
const now = new Date("2026-12-03T12:00:00.000Z");
function makeSnapshot(overrides: Partial<NormalizedMarketSnapshot> = {}): NormalizedMarketSnapshot { return { mintAddress: "So11111111111111111111111111111111111111112", pairAddress: "pair-1", dexId: "raydium", priceUsd: 1, liquidityUsd: 60000, volume24hUsd: 90000, marketCapUsd: 1000000, priceChange24hPct: 12, tokenAgeMinutes: null, provider: "dexscreener", observedAt: now.toISOString(), missingFields: ["tokenAgeMinutes"], ...overrides }; }
const safeRisk: RiskEvidence = { mintAuthorityRevoked: true, freezeAuthorityRevoked: true, liquidityLockedOrBurned: true, top10TokenAccountConcentrationPct: 25, honeypotDetected: false, checkedAt: now.toISOString() };
describe("assessTokenSignal", () => {
  it("keeps unknown safety evidence on WATCH", () => { const r = assessTokenSignal(makeSnapshot(), { ...safeRisk, honeypotDetected: null }, now); expect(r.status).toBe("WATCH"); expect(r.reasons).toContain("risk_evidence_missing"); });
  it("rejects stale market data", () => { const old = new Date(now.getTime() - 120000).toISOString(); const r = assessTokenSignal(makeSnapshot({ observedAt: old }), safeRisk, now); expect(r.status).toBe("REJECT"); expect(r.reasons).toContain("stale_market_data"); });
  it("rejects low liquidity", () => { const r = assessTokenSignal(makeSnapshot({ liquidityUsd: 2000 }), safeRisk, now); expect(r.status).toBe("REJECT"); expect(r.reasons).toContain("insufficient_liquidity"); });
  it("rejects a detected honeypot", () => { const r = assessTokenSignal(makeSnapshot(), { ...safeRisk, honeypotDetected: true }, now); expect(r.status).toBe("REJECT"); expect(r.reasons).toContain("honeypot_or_sell_restriction_detected"); });
  it("bounds scores between zero and one hundred", () => { const r = assessTokenSignal(makeSnapshot(), safeRisk, now); expect(r.score).toBeGreaterThanOrEqual(0); expect(r.score).toBeLessThanOrEqual(100); });
});