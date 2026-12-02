/**
 * Provider boundary for Solana market data.
 *
 * This module normalizes DexScreener-shaped responses only. It does not fetch
 * network data, infer holder distribution, verify LP locks, or approve trades.
 */
export interface NormalizedMarketSnapshot {
  mintAddress: string;
  pairAddress: string;
  dexId: string | null;
  priceUsd: number;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  marketCapUsd: number | null;
  priceChange24hPct: number | null;
  tokenAgeMinutes: number | null;
  provider: "dexscreener";
  observedAt: string;
  missingFields: string[];
}

interface DexToken {
  address?: unknown;
  symbol?: unknown;
  name?: unknown;
}

interface DexPair {
  chainId?: unknown;
  pairAddress?: unknown;
  dexId?: unknown;
  baseToken?: DexToken;
  priceUsd?: unknown;
  liquidity?: { usd?: unknown };
  volume?: { h24?: unknown };
  marketCap?: unknown;
  fdv?: unknown;
  priceChange?: { h24?: unknown };
  pairCreatedAt?: unknown;
}

interface DexTokenResponse {
  pairs?: unknown;
}

function finiteNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Select the most liquid Solana pair whose base token exactly matches mintAddress.
 * Returns null when no trustworthy price-bearing pair is available.
 */
export function normalizeDexScreenerToken(
  mintAddress: string,
  payload: DexTokenResponse,
  observedAt = new Date()
): NormalizedMarketSnapshot | null {
  if (!mintAddress.trim() || !Number.isFinite(observedAt.getTime())) return null;
  if (!Array.isArray(payload.pairs)) return null;

  const candidates = (payload.pairs as DexPair[]).filter((pair) =>
    pair &&
    pair.chainId === "solana" &&
    pair.baseToken?.address === mintAddress &&
    typeof pair.pairAddress === "string" &&
    pair.pairAddress.length > 0 &&
    (finiteNumber(pair.priceUsd) ?? 0) > 0
  );

  if (candidates.length === 0) return null;

  candidates.sort((a, b) =>
    (finiteNumber(b.liquidity?.usd) ?? -1) -
    (finiteNumber(a.liquidity?.usd) ?? -1)
  );

  const pair = candidates[0];
  if (!pair) return null;

  const liquidityUsd = finiteNumber(pair.liquidity?.usd);
  const volume24hUsd = finiteNumber(pair.volume?.h24);
  const marketCapUsd = finiteNumber(pair.marketCap) ?? finiteNumber(pair.fdv);
  const priceChange24hPct = finiteNumber(pair.priceChange?.h24);
  const createdAtMs = finiteNumber(pair.pairCreatedAt);
  const tokenAgeMinutes = createdAtMs !== null && createdAtMs > 0 && createdAtMs <= observedAt.getTime()
    ? (observedAt.getTime() - createdAtMs) / 60_000
    : null;

  const missingFields: string[] = [];
  if (liquidityUsd === null) missingFields.push("liquidityUsd");
  if (volume24hUsd === null) missingFields.push("volume24hUsd");
  if (marketCapUsd === null) missingFields.push("marketCapUsd");
  if (priceChange24hPct === null) missingFields.push("priceChange24hPct");
  if (tokenAgeMinutes === null) missingFields.push("tokenAgeMinutes");

  return {
    mintAddress,
    pairAddress: pair.pairAddress as string,
    dexId: typeof pair.dexId === "string" ? pair.dexId : null,
    priceUsd: finiteNumber(pair.priceUsd) as number,
    liquidityUsd,
    volume24hUsd,
    marketCapUsd,
    priceChange24hPct,
    tokenAgeMinutes,
    provider: "dexscreener",
    observedAt: observedAt.toISOString(),
    missingFields
  };
}
