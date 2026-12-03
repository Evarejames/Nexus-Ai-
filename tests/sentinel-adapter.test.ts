import { describe, expect, it } from "vitest";
import { adaptSentinelEvidence } from "../src/core/sentinel-adapter";

describe("adaptSentinelEvidence", () => {
  it("preserves unknown LP and sellability evidence", () => {
    const result = adaptSentinelEvidence({
      mintAuthorityRevoked: true,
      freezeAuthorityRevoked: true,
      top10TokenAccountConcentrationPct: 42,
      liquidityLockedOrBurned: null,
      honeypotDetected: null,
      checkedAt: new Date().toISOString()
    });
    expect(result.mintAuthorityRevoked).toBe(true);
    expect(result.freezeAuthorityRevoked).toBe(true);
    expect(result.top10TokenAccountConcentrationPct).toBe(42);
    expect(result.liquidityLockedOrBurned).toBeNull();
    expect(result.honeypotDetected).toBeNull();
  });

  it("does not treat malformed concentration as evidence", () => {
    const result = adaptSentinelEvidence({
      top10TokenAccountConcentrationPct: 140,
      checkedAt: new Date().toISOString()
    });
    expect(result.top10TokenAccountConcentrationPct).toBeNull();
  });

  it("rejects a future evidence timestamp", () => {
    const result = adaptSentinelEvidence({
      mintAuthorityRevoked: true,
      checkedAt: new Date(Date.now() + 60000).toISOString()
    });
    expect(result.checkedAt).toBeNull();
  });

  it("maps a missing payload to fully unknown risk", () => {
    const result = adaptSentinelEvidence(null);
    expect(result).toEqual({
      mintAuthorityRevoked: null,
      freezeAuthorityRevoked: null,
      liquidityLockedOrBurned: null,
      top10TokenAccountConcentrationPct: null,
      honeypotDetected: null,
      checkedAt: null
    });
  });
});
