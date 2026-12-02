import { describe, expect, it } from "vitest";
import { buildTokenRiskInput } from "../src/core/risk-evidence";
import type { NormalizedMarketSnapshot } from "../src/core/market-data";
import type { Evidence } from "../src/core/risk";

const observedAt = "2026-12-02T12:00:00.000Z";
const unknown = <T,>(reason: string): Evidence<T> => ({ status: "unknown", reason });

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
});
