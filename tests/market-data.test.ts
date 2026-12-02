import { describe, expect, it } from "vitest";
import { normalizeDexScreenerToken } from "../src/core/market-data";

const mint = "So11111111111111111111111111111111111111112";
const now = new Date("2026-12-02T12:00:00.000Z");
const payload = {
  pairs: [
    {
      chainId: "ethereum",
      pairAddress: "wrong-chain",
      baseToken: { address: mint },
      priceUsd: "2"
    },
    {
      chainId: "solana",
      pairAddress: "low-liquidity",
      dexId: "raydium",
      baseToken: { address: mint },
      priceUsd: "1.25",
      liquidity: { usd: 1000 },
      volume: { h24: 5000 },
      marketCap: 100000,
      priceChange: { h24: 3 },
      pairCreatedAt: Date.parse("2026-12-02T10:00:00.000Z")
    },
    {
      chainId: "solana",
      pairAddress: "best-pair",
      dexId: "orca",
      baseToken: { address: mint },
      priceUsd: "1.50",
      liquidity: { usd: 9000 },
      volume: { h24: 12000 },
      fdv: 250000,
      priceChange: { h24: "-2.5" },
      pairCreatedAt: Date.parse("2026-12-02T09:00:00.000Z")
    },
    {
      chainId: "solana",
      pairAddress: "not-the-token",
      baseToken: { address: "DifferentMint" },
      priceUsd: "99",
      liquidity: { usd: 999999 }
    }
  ]
};

describe("normalizeDexScreenerToken", () => {
  it("selects the highest-liquidity matching Solana pair without mislabeling pair age", () => {
    const result = normalizeDexScreenerToken(mint, payload, now);
    expect(result?.pairAddress).toBe("best-pair");
    expect(result?.priceUsd).toBe(1.5);
    expect(result?.liquidityUsd).toBe(9000);
    expect(result?.marketCapUsd).toBe(250000);
    expect(result?.tokenAgeMinutes).toBeNull();
    expect(result?.missingFields).toContain("tokenAgeMinutes");
  });

  it("keeps token age unknown even when pairCreatedAt is present and in the past", () => {
    const result = normalizeDexScreenerToken(mint, payload, now);
    expect(result?.tokenAgeMinutes).toBeNull();
    expect(result?.missingFields).toContain("tokenAgeMinutes");
  });

  it("rejects non-Solana and non-matching pairs", () => {
    expect(normalizeDexScreenerToken("UnknownMint", payload, now)).toBeNull();
  });

  it("rejects pairs without a positive finite price", () => {
    const result = normalizeDexScreenerToken(mint, {
      pairs: [{ chainId: "solana", pairAddress: "bad", baseToken: { address: mint }, priceUsd: "NaN" }]
    }, now);
    expect(result).toBeNull();
  });

  it("keeps missing metrics explicit instead of inventing values", () => {
    const result = normalizeDexScreenerToken(mint, {
      pairs: [{
        chainId: "solana",
        pairAddress: "partial",
        baseToken: { address: mint },
        priceUsd: "0.25"
      }]
    }, now);
    expect(result?.liquidityUsd).toBeNull();
    expect(result?.volume24hUsd).toBeNull();
    expect(result?.tokenAgeMinutes).toBeNull();
    expect(result?.missingFields).toContain("liquidityUsd");
    expect(result?.missingFields).toContain("tokenAgeMinutes");
  });

  it("returns null for malformed payloads or invalid observation time", () => {
    expect(normalizeDexScreenerToken(mint, {}, now)).toBeNull();
    expect(normalizeDexScreenerToken(mint, payload, new Date("invalid"))).toBeNull();
  });
});
