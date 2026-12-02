const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });

function num(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (String(value).trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(9000)
  });
  if (response.status === 429) throw new Error("provider_rate_limited");
  if (!response.ok) throw new Error("provider_unavailable");
  return await response.json();
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });

  const auth = request.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return json(401, { error: "authentication_required" });

  try {
    const [profilesRaw, latestBoostsRaw, topBoostsRaw] = await Promise.all([
      getJson("https://api.dexscreener.com/token-profiles/latest/v1"),
      getJson("https://api.dexscreener.com/token-boosts/latest/v1"),
      getJson("https://api.dexscreener.com/token-boosts/top/v1")
    ]);

    const candidates = new Map<string, Set<string>>();
    const add = (raw: unknown, signal: string) => {
      if (!Array.isArray(raw)) return;
      for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const row = item as Record<string, unknown>;
        if (row.chainId !== "solana" || typeof row.tokenAddress !== "string") continue;
        const mint = row.tokenAddress;
        if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) continue;
        if (!candidates.has(mint)) candidates.set(mint, new Set());
        candidates.get(mint)!.add(signal);
      }
    };
    add(profilesRaw, "recent_profile");
    add(latestBoostsRaw, "recently_boosted");
    add(topBoostsRaw, "top_boosted");

    const mints = [...candidates.keys()].slice(0, 30);
    if (!mints.length) return json(200, {
      data: [], source: "DexScreener", observedAt: new Date().toISOString(),
      message: "No Solana candidates were returned by discovery feeds."
    });

    const pairsRaw = await getJson(
      "https://api.dexscreener.com/tokens/v1/solana/" + mints.map(encodeURIComponent).join(",")
    );
    if (!Array.isArray(pairsRaw)) return json(502, { error: "unexpected_market_data_response" });

    const best = new Map<string, Record<string, any>>();
    for (const raw of pairsRaw) {
      if (!raw || typeof raw !== "object") continue;
      const pair = raw as Record<string, any>;
      const mint = pair.baseToken?.address;
      if (pair.chainId !== "solana" || typeof mint !== "string" || !candidates.has(mint)) continue;
      if ((num(pair.priceUsd) ?? 0) <= 0 || typeof pair.pairAddress !== "string") continue;
      const prior = best.get(mint);
      if (!prior || (num(pair.liquidity?.usd) ?? 0) > (num(prior.liquidity?.usd) ?? 0)) best.set(mint, pair);
    }

    const observedAt = new Date().toISOString();
    const data = [...best.entries()].map(([mint, pair]) => ({
      mintAddress: mint,
      name: typeof pair.baseToken?.name === "string" ? pair.baseToken.name : "Unknown",
      symbol: typeof pair.baseToken?.symbol === "string" ? pair.baseToken.symbol : "—",
      priceUsd: num(pair.priceUsd),
      liquidityUsd: num(pair.liquidity?.usd),
      volume24hUsd: num(pair.volume?.h24),
      marketCapUsd: num(pair.marketCap) ?? num(pair.fdv),
      priceChange24hPct: num(pair.priceChange?.h24),
      buys24h: num(pair.txns?.h24?.buys),
      sells24h: num(pair.txns?.h24?.sells),
      pairAddress: pair.pairAddress,
      dexId: typeof pair.dexId === "string" ? pair.dexId : null,
      pairCreatedAt: num(pair.pairCreatedAt),
      url: typeof pair.url === "string" ? pair.url : null,
      imageUrl: typeof pair.info?.imageUrl === "string" ? pair.info.imageUrl : null,
      discoverySignals: [...(candidates.get(mint) ?? [])]
    }))
      .sort((a, b) => (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0));

    return json(200, {
      data, source: "DexScreener", observedAt,
      refreshHintSeconds: 30,
      disclaimer: "Discovery feeds include recently profiled and boosted tokens; boosts are paid visibility and do not indicate safety or quality. Data may be incomplete or delayed. Not a trade signal."
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "discovery_failed";
    return json(message === "provider_rate_limited" ? 503 : 502, {
      error: message,
      retryable: true
    });
  }
});
