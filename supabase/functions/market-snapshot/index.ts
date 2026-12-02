import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function finiteNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function getServerSecret(): string | null {
  const secretMap = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (secretMap) {
    try {
      const parsed = JSON.parse(secretMap) as Record<string, unknown>;
      if (typeof parsed.default === "string" && parsed.default.length > 0) return parsed.default;
    } catch {
      // Fall back to the legacy server-only service-role key during migration.
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? null;
}

function normalizeDexScreenerToken(mintAddress: string, pairs: unknown[], observedAt = new Date()) {
  if (!mintAddress.trim() || !Number.isFinite(observedAt.getTime())) return null;
  const candidates = pairs.filter((raw) => {
    if (!raw || typeof raw !== "object") return false;
    const pair = raw as Record<string, any>;
    return pair.chainId === "solana" &&
      pair.baseToken?.address === mintAddress &&
      typeof pair.pairAddress === "string" &&
      pair.pairAddress.length > 0 &&
      (finiteNumber(pair.priceUsd) ?? 0) > 0;
  }) as Record<string, any>[];
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (finiteNumber(b.liquidity?.usd) ?? -1) - (finiteNumber(a.liquidity?.usd) ?? -1));
  const pair = candidates[0];
  if (!pair) return null;
  const liquidityUsd = finiteNumber(pair.liquidity?.usd);
  const volume24hUsd = finiteNumber(pair.volume?.h24);
  const marketCapUsd = finiteNumber(pair.marketCap) ?? finiteNumber(pair.fdv);
  const priceChange24hPct = finiteNumber(pair.priceChange?.h24);
  const pairCreatedAtMs = finiteNumber(pair.pairCreatedAt);
  // Pair age is not token creation age. Keep token age unknown until independently sourced.
  const missingFields: string[] = [];
  if (liquidityUsd === null) missingFields.push("liquidityUsd");
  if (volume24hUsd === null) missingFields.push("volume24hUsd");
  if (marketCapUsd === null) missingFields.push("marketCapUsd");
  if (priceChange24hPct === null) missingFields.push("priceChange24hPct");
  missingFields.push("tokenAgeMinutes");
  return {
    mintAddress,
    symbol: typeof pair.baseToken?.symbol === "string" ? pair.baseToken.symbol : null,
    name: typeof pair.baseToken?.name === "string" ? pair.baseToken.name : null,
    pairAddress: pair.pairAddress as string,
    dexId: typeof pair.dexId === "string" ? pair.dexId : null,
    priceUsd: finiteNumber(pair.priceUsd) as number,
    liquidityUsd,
    volume24hUsd,
    marketCapUsd,
    priceChange24hPct,
    pairAgeMinutes: pairCreatedAtMs !== null && pairCreatedAtMs > 0 && pairCreatedAtMs <= observedAt.getTime()
      ? (observedAt.getTime() - pairCreatedAtMs) / 60000 : null,
    tokenAgeMinutes: null,
    provider: "dexscreener",
    observedAt: observedAt.toISOString(),
    missingFields
  };
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { error: "method_not_allowed" });

  let body: unknown;
  try { body = await request.json(); } catch { return jsonResponse(400, { error: "invalid_json" }); }
  const mintAddress = typeof body === "object" && body !== null && "mintAddress" in body
    ? (body as { mintAddress?: unknown }).mintAddress : null;
  if (typeof mintAddress !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mintAddress)) {
    return jsonResponse(400, { error: "invalid_solana_mint_address" });
  }

  const endpoint = `https://api.dexscreener.com/tokens/v1/solana/${encodeURIComponent(mintAddress)}`;
  try {
    const upstream = await fetch(endpoint, {
      method: "GET", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000)
    });
    if (upstream.status === 404) return jsonResponse(404, { error: "token_market_data_not_found" });
    if (upstream.status === 429) return jsonResponse(503, { error: "market_data_provider_rate_limited" });
    if (!upstream.ok) return jsonResponse(502, { error: "market_data_provider_unavailable" });
    const payload: unknown = await upstream.json();
    if (!Array.isArray(payload)) return jsonResponse(502, { error: "unexpected_market_data_response" });

    const snapshot = normalizeDexScreenerToken(mintAddress, payload, new Date());
    if (!snapshot) return jsonResponse(404, { error: "no_matching_solana_pair" });

    let snapshotId: string | null = null;
    let persistenceError: string | null = null;
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serverSecret = getServerSecret();

    if (supabaseUrl && serverSecret) {
      const admin = createClient(supabaseUrl, serverSecret, {
        auth: { autoRefreshToken: false, persistSession: false }
      });

      // market_snapshots has a foreign key to tokens; create/update the reference row first.
      const { error: tokenError } = await admin.from("tokens").upsert({
        mint_address: snapshot.mintAddress,
        symbol: snapshot.symbol,
        name: snapshot.name,
        updated_at: snapshot.observedAt
      }, { onConflict: "mint_address" });

      if (tokenError) {
        persistenceError = "token_reference_persistence_failed";
      } else {
        const { data, error } = await admin.from("market_snapshots").insert({
          mint_address: snapshot.mintAddress,
          provider: snapshot.provider,
          observed_at: snapshot.observedAt,
          price_usd: snapshot.priceUsd,
          liquidity_usd: snapshot.liquidityUsd,
          volume_24h_usd: snapshot.volume24hUsd,
          market_cap_usd: snapshot.marketCapUsd,
          raw_payload: {
            pairAddress: snapshot.pairAddress,
            dexId: snapshot.dexId,
            pairAgeMinutes: snapshot.pairAgeMinutes,
            priceChange24hPct: snapshot.priceChange24hPct,
            tokenAgeMinutes: null,
            missingFields: snapshot.missingFields
          }
        }).select("id").single();

        if (error) persistenceError = "snapshot_persistence_failed";
        else snapshotId = data.id;
      }
    } else {
      persistenceError = "server_persistence_credentials_unavailable";
    }

    return jsonResponse(200, {
      data: snapshot,
      snapshotId,
      persisted: snapshotId !== null,
      persistenceError,
      source: "DexScreener",
      disclaimer: "Market data can be delayed or incomplete. Pair age is not token age. This endpoint does not assess token safety or authorize trades."
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return jsonResponse(timedOut ? 504 : 502, {
      error: timedOut ? "market_data_provider_timeout" : "market_data_fetch_failed"
    });
  }
});
