const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const MINT_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function respond(status: number, payload: Record<string, unknown>): Response {
  return new Response(JSON.stringify(payload), { status, headers: corsHeaders });
}

function parseAuthorities(account: unknown, observedAt: string) {
  const unknown = (reason: string) => ({ status: "unknown", reason, observedAt });
  if (!account || typeof account !== "object") {
    const evidence = unknown("mint account is missing");
    return { mintAuthorityRenounced: evidence, freezeAuthorityRenounced: evidence };
  }

  const value = account as { owner?: unknown; data?: unknown };
  if (value.owner !== TOKEN_PROGRAM && value.owner !== TOKEN_2022_PROGRAM) {
    const evidence = unknown("account owner is not a recognized SPL Token program");
    return { mintAuthorityRenounced: evidence, freezeAuthorityRenounced: evidence };
  }
  if (!Array.isArray(value.data) || typeof value.data[0] !== "string" ||
      (value.data[1] !== "base64" && value.data[1] !== undefined)) {
    const evidence = unknown("mint account data is malformed");
    return { mintAuthorityRenounced: evidence, freezeAuthorityRenounced: evidence };
  }

  try {
    const decoded = atob(value.data[0]);
    const bytes = Uint8Array.from(decoded, (c) => c.charCodeAt(0));
    if (bytes.length < 82) throw new Error("short_mint_data");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const mintOption = view.getUint32(0, true);
    const freezeOption = view.getUint32(46, true);
    if (![0, 1].includes(mintOption) || ![0, 1].includes(freezeOption)) {
      throw new Error("invalid_authority_option");
    }
    return {
      mintAuthorityRenounced: { status: "known", value: mintOption === 0, observedAt },
      freezeAuthorityRenounced: { status: "known", value: freezeOption === 0, observedAt }
    };
  } catch {
    const evidence = unknown("mint account layout could not be parsed");
    return { mintAuthorityRenounced: evidence, freezeAuthorityRenounced: evidence };
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond(405, { error: "method_not_allowed" });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return respond(400, { error: "invalid_json" });
  }

  const mintAddress = typeof body === "object" && body !== null && "mintAddress" in body
    ? (body as { mintAddress?: unknown }).mintAddress
    : null;
  if (typeof mintAddress !== "string" || !MINT_PATTERN.test(mintAddress)) {
    return respond(400, { error: "invalid_solana_mint_address" });
  }

  const rpcUrl = Deno.env.get("SOLANA_RPC_URL") || "https://api.mainnet-beta.solana.com";
  const observedAt = new Date().toISOString();
  try {
    const rpcResponse = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "nexus-mint-authority",
        method: "getAccountInfo",
        params: [mintAddress, { encoding: "base64", commitment: "confirmed" }]
      }),
      signal: AbortSignal.timeout(10_000)
    });

    if (rpcResponse.status === 429) return respond(503, { error: "solana_rpc_rate_limited" });
    if (!rpcResponse.ok) return respond(502, { error: "solana_rpc_unavailable" });

    const payload: unknown = await rpcResponse.json();
    if (!payload || typeof payload !== "object") return respond(502, { error: "invalid_solana_rpc_response" });
    const rpc = payload as {
      error?: unknown;
      result?: { context?: { slot?: unknown }; value?: unknown };
    };
    if (rpc.error) return respond(502, { error: "solana_rpc_error" });
    if (!rpc.result || !("value" in rpc.result)) {
      return respond(502, { error: "invalid_solana_rpc_response" });
    }

    const evidence = parseAuthorities(rpc.result.value, observedAt);
    return respond(200, {
      mintAddress,
      evidence,
      source: "Solana mainnet RPC",
      commitment: "confirmed",
      slot: typeof rpc.result.context?.slot === "number" ? rpc.result.context.slot : null,
      observedAt,
      disclaimer: "This checks only SPL mint and freeze authority option flags. It does not verify holder concentration, LP locks, token age, honeypots, or overall token safety."
    });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return respond(timeout ? 504 : 502, {
      error: timeout ? "solana_rpc_timeout" : "solana_rpc_request_failed"
    });
  }
});
