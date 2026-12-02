import { describe, expect, it } from "vitest";
import { assessTokenRisk, type Evidence, type TokenRiskInput } from "../src/core/risk";

const timestamp = "2026-12-02T12:00:00.000Z";
const known = <T,>(value: T): Evidence<T> => ({ status: "known", value, observedAt: timestamp });

const safeFixture: TokenRiskInput = {
  mintAuthorityRenounced: known(true),
  freezeAuthorityRenounced: known(true),
  liquidityUsd: known(100_000),
  volume24hUsd: known(200_000),
  tokenAgeMinutes: known(240),
  top10HolderPct: known(25),
  lpLockedOrBurned: known(true)
};

describe("assessTokenRisk", () => {
  const now = new Date(timestamp);

  it("passes a complete fixture that meets the MVP rules", () => {
    expect(assessTokenRisk(safeFixture, now).status).toBe("PASS");
  });

  it("blocks when mint authority remains active", () => {
    const result = assessTokenRisk({
      ...safeFixture,
      mintAuthorityRenounced: known(false)
    }, now);
    expect(result.status).toBe("BLOCKED");
    expect(result.reasons).toContain("Mint authority is still active");
  });

  it("blocks when critical evidence is unknown", () => {
    const result = assessTokenRisk({
      ...safeFixture,
      lpLockedOrBurned: { status: "unknown", reason: "provider did not return LP data" }
    }, now);
    expect(result.status).toBe("BLOCKED");
    expect(result.reasons.some(reason => reason.includes("LP lock/burn status"))).toBe(true);
  });

  it("blocks stale evidence", () => {
    const result = assessTokenRisk({
      ...safeFixture,
      liquidityUsd: { status: "known", value: 100_000, observedAt: "2026-12-02T11:00:00.000Z" }
    }, now);
    expect(result.status).toBe("BLOCKED");
    expect(result.reasons.some(reason => reason.includes("stale"))).toBe(true);
  });

  it("never allows a high score to override a hard block", () => {
    const result = assessTokenRisk({
      ...safeFixture,
      freezeAuthorityRenounced: known(false)
    }, now);
    expect(result.score).toBeGreaterThan(0);
    expect(result.status).toBe("BLOCKED");
  });
});
