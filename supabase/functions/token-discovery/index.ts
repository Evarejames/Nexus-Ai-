import { corsHeaders, jsonResponse } from "../_shared/http.ts";

type Profile = { chainId?: unknown; tokenAddress?: unknown; url?: unknown; description?: unknown; };
type Pair = { chainId?: unknown; pairAddress?: unknown; dexId?: unknown; baseToken?: { address?: unknown; symbol?: unknown; name?: unknown }; priceUsd?: unknown; liquidity?: { usd?: unknown }; volume?: { h24?: unknown }; marketCap?: unknown; fdv?: unknown; priceChange?: { h24?: unknown }; pairCreatedAt?: unknown; };
type Candidate = { mintAddress: string; symbol: string | null; name: string | null; pairAddress: string; dexId: string | null; priceUsd: number; liquidityUsd: number | null; volume24hUsd: number | null; marketCapUsd: number | null; priceChange24hPct: number | null; pairAgeMinutes: number | null; tokenAgeMinutes: null; source: "dexscreener_latest_profile"; profileUrl: string | null; missingFields: string[]; riskEvidence: null; signalStatus: "WATCH"; };

function numberOrNull(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const n = Number(value); return Number.isFinite(n) ? n : null;
}
function validSolanaAddress(value: unknown): value is string {
  return typeof value === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}
function selectCandidate(mint: string, pairs: Pair[], profileUrl: string | null, now: Date): Candidate | null {
  const matches = pairs.filter((p) => p.chainId === "solana" && p.baseToken?.address === mint && typeof p.pairAddress === "string" && p.pairAddress.length > 0 && (numberOrNull(p.priceUsd) ?? 0) > 0);
  matches.sort((a, b) => (numberOrNull(b.liquidity?.usd) ?? -1) - (numberOrNull(a.liquidity?.usd) ?? -1));
  const p = matches[0]; if (!p || typeof p.pairAddress !== "string") return null;
  const liquidityUsd = numberOrNull(p.liquidity?.usd);
  const volume24hUsd = numberOrNull(p.volume?.h24);
  const marketCapUsd = numberOrNull(p.marketCap) ?? numberOrNull(p.fdv);
  const priceChange24hPct = numberOrNull(p.priceChange?.h24);
  const createdAt = numberOrNull(p.pairCreatedAt);
  const pairAgeMinutes = createdAt !== null && createdAt > 0 && createdAt <= now.getTime() ? (now.getTime() - createdAt) / 60000 : null;
  const missingFields: string[] = [];
  if (liquidityUsd === null) missingFields.push("liquidityUsd");
  if (volume24hUsd === null) missingFields.push("volume24hUsd");
  if (marketCapUsd === null) missingFields.push("marketCapUsd");
  if (priceChange24hPct === null) missingFields.push("priceChange24hPct");
  missingFields.push("tokenAgeMinutes", "riskEvidence");
  return { mintAddress: mint, symbol: typeof p.baseToken?.symbol === "string" ? p.baseToken.symbol : null, name: typeof p.baseToken?.name === "string" ? p.baseToken.name : null, pairAddress: p.pairAddress, dexId: typeof p.dexId === "string" ? p.dexId : null, priceUsd: numberOrNull(p.priceUsd) as number, liquidityUsd, volume24hUsd, marketCapUsd, priceChange24hPct, pairAgeMinutes, tokenAgeMinutes: null, source: "dexscreener_latest_profile", profileUrl, missingFields, riskEvidence: null, signalStatus: "WATCH" };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { error: "method_not_allowed" });
  let body: unknown;
  try { body = await request.json(); } catch { return jsonResponse(400, { error: "invalid_json" }); }
  const requestedLimit = typeof body === "object" && body !== null && "limit" in body ? Number((body as { limit?: unknown }).limit) : 20;
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 30) return jsonResponse(400, { error: "limit_must_be_integer_between_1_and_30" });
  try {
    const profilesResponse = await fetch("https://api.dexscreener.com/token-profiles/latest/v1", { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (profilesResponse.status === 429) return jsonResponse(503, { error: "market_data_provider_rate_limited" });
    if (!profilesResponse.ok) return jsonResponse(502, { error: "profile_provider_unavailable" });
    const profilePayload: unknown = await profilesResponse.json();
    if (!Array.isArray(profilePayload)) return jsonResponse(502, { error: "unexpected_profile_response" });
    const profiles = profilePayload as Profile[];
    const seen = new Set<string>();
    const selected: Array<{ mint: string; url: string | null }> = [];
    for (const profile of profiles) {
      if (profile?.chainId !== "solana" || !validSolanaAddress(profile.tokenAddress) || seen.has(profile.tokenAddress)) continue;
      seen.add(profile.tokenAddress);
      selected.push({ mint: profile.tokenAddress, url: typeof profile.url === "string" ? profile.url : null });
      if (selected.length >= requestedLimit) break;
    }
    if (selected.length === 0) return jsonResponse(200, { data: [], source: "DexScreener latest token profiles", observedAt: new Date().toISOString(), note: "This feed is a promoted-profile discovery source, not a complete or unbiased feed of newly launched tokens." });
    const addresses = selected.map((x) => x.mint).join(",");
    const pairsResponse = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${encodeURIComponent(addresses)}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
    if (pairsResponse.status === 429) return jsonResponse(503, { error: "market_data_provider_rate_limited" });
    if (!pairsResponse.ok) return jsonResponse(502, { error: "pair_provider_unavailable" });
    const pairPayload: unknown = await pairsResponse.json();
    if (!Array.isArray(pairPayload)) return jsonResponse(502, { error: "unexpected_pair_response" });
    const pairs = pairPayload as Pair[];
    const now = new Date();
    const candidates = selected.map((item) => selectCandidate(item.mint, pairs, item.url, now)).filter((item): item is Candidate => item !== null);
    candidates.sort((a, b) => (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1));
    return jsonResponse(200, { data: candidates, observedAt: now.toISOString(), source: "DexScreener latest token profiles + token pairs", candidateCount: candidates.length, requestedLimit, disclaimer: "Latest token profiles are a promoted-profile feed, not a complete or unbiased new-token feed. Pair age is not token age. Risk evidence is not yet integrated; all candidates remain WATCH. This endpoint does not authorize paper or live trades." });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return jsonResponse(timedOut ? 504 : 502, { error: timedOut ? "market_data_provider_timeout" : "discovery_fetch_failed" });
  }
});