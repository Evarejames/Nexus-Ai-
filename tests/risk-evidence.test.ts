import { describe, expect, it } from "vitest";
import { assessTokenRisk } from "../src/core/risk";
import { buildTokenRiskInput } from "../src/core/risk-evidence";
import type { NormalizedMarketSnapshot } from "../src/core/market-data";
import type { Evidence } from "../src/core/risk";

const observedAt = "2026-12-02T12:00:00.000Z";
const unknown = <T,>(reason: string): Evidence<T> => ({ status: "unknown", reason });
const known = <T,>(value: T): Evidence<T> => ({ status: "known", value, observedAt });

const snapshot: NormalizedMarketSnapshot = {
  mintAddress: "So11111111111111111111111111111111111111112",
  pairAddress: "pair",
  dexId: "raydium",
  priceUsd: 1,
  liquidityUsd: 100_000,
  volume24hUsd: 200_000,
  marketCapUsd: 1_000_000,
  priceChange24hPct: 2,
  tokenAgeMinutes: 10_000,
  provider: "dexscreener",
  observedAt,
  missingFields: []
};

describe("buildTokenRiskInput", () => {
  it("does not treat DEX pair age as token creation age", () => {
    const input = buildTokenRiskInput(snapshot, {
      mintAuthorityRenounced: unknown("not checked"),
      freezeAuthorityRenounced: unknown("not checked"),
      top10HolderPct: unknown("not checked"),
      lpLockedOrBurned: unknown("not checked")
    });

    expect(input.tokenAgeMinutes.status).toBe("unknown");
    if (input.tokenAgeMinutes.status === "unknown") {
      expect(input.tokenAgeMinutes.reason).toContain("token creation time");
    }
  });

  it("preserves available market values and missing-data states", () => {
    const input = buildTokenRiskInput(
      { ...snapshot, liquidityUsd: null },
      {
        mintAuthorityRenounced: unknown("not checked"),
        freezeAuthorityRenounced: unknown("not checked"),
        top10HolderPct: unknown("not checked"),
        lpLockedOrBurned: unknown("not checked")
      }
    );

    expect(input.liquidityUsd.status).toBe("unknown");
    expect(input.volume24hUsd).toEqual({
      status: "known",
      value: 200_000,
      observedAt
    });
  });

  it("blocks a token when current app evidence is insufficient for a defensible pass", () => {
    const input = buildTokenRiskInput(snapshot, {
      mintAuthorityRenounced: known(true),
      freezeAuthorityRenounced: known(true),
      // The largest-account sample cannot establish true wallet concentration.
      top10HolderPct: unknown("complete wallet concentration is not available"),
      // LP lock/burn and independently verified token creation time are not implemented.
      lpLockedOrBurned: unknown("LP lock/burn status is not verified")
    });

    const result = assessTokenRisk(input, new Date(observedAt));

    expect(result.status).toBe("BLOCKED");
    expect(result.reasons.some(reason => reason.includes("Top-10 holder concentration"))).toBe(true);
    expect(result.reasons.some(reason => reason.includes("token creation time"))).toBe(true);
    expect(result.reasons.some(reason => reason.includes("LP lock/burn status"))).toBe(true);
  });
});
