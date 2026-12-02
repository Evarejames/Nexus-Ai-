import { normalizeDexScreenerToken } from "../../../src/core/market-data.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

function jsonResponse(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { error: "method_not_allowed" });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(400, { error: "invalid_json" });
  }

  const mintAddress =
    typeof body === "object" && body !== null && "mintAddress" in body
      ? (body as { mintAddress?: unknown }).mintAddress
      : null;

  if (
    typeof mintAddress !== "string" ||
    !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mintAddress)
  ) {
    return jsonResponse(400, { error: "invalid_solana_mint_address" });
  }

  const endpoint = `https://api.dexscreener.com/tokens/v1/solana/${encodeURIComponent(mintAddress)}`;

  try {
    const upstream = await fetch(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000)
    });

    if (upstream.status === 404) {
      return jsonResponse(404, { error: "token_market_data_not_found" });
    }
    if (upstream.status === 429) {
      return jsonResponse(503, { error: "market_data_provider_rate_limited" });
    }
    if (!upstream.ok) {
      return jsonResponse(502, { error: "market_data_provider_unavailable" });
    }

    const providerPayload: unknown = await upstream.json();
    if (!Array.isArray(providerPayload)) {
      return jsonResponse(502, { error: "unexpected_market_data_response" });
    }

    const snapshot = normalizeDexScreenerToken(
      mintAddress,
      { pairs: providerPayload },
      new Date()
    );

    if (!snapshot) {
      return jsonResponse(404, { error: "no_matching_solana_pair" });
    }

    return jsonResponse(200, {
      data: snapshot,
      source: "DexScreener",
      disclaimer: "Market data can be delayed or incomplete. This endpoint does not assess token safety or authorize trades."
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return jsonResponse(timedOut ? 504 : 502, {
      error: timedOut ? "market_data_provider_timeout" : "market_data_fetch_failed"
    });
  }
});
