import { corsHeaders, jsonResponse } from "../_shared/http.ts";

const TOKEN_PROGRAMS = new Set([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"
]);
type RpcResult = { result?: any; error?: { message?: string } };

async function rpc(url: string, method: string, params: unknown[]): Promise<any> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: method, method, params }),
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error("rpc_http_error");
  const payload = await response.json() as RpcResult;
  if (payload.error) throw new Error("rpc_method_error");
  return payload.result;
}

function decodeMintAuthorities(base64: string): { mintAuthorityRevoked: boolean; freezeAuthorityRevoked: boolean } {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  if (bytes.length < 82) throw new Error("invalid_mint_account_data");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    mintAuthorityRevoked: view.getUint32(0, true) === 0,
    freezeAuthorityRevoked: view.getUint32(46, true) === 0
  };
}

function validAddress(value: unknown): value is string {
  return typeof value === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return jsonResponse(405, { error: "method_not_allowed" });

  let body: unknown;
  try { body = await request.json(); } catch { return jsonResponse(400, { error: "invalid_json" }); }
  const mintAddress = typeof body === "object" && body !== null && "mintAddress" in body
    ? (body as { mintAddress?: unknown }).mintAddress : null;
  if (!validAddress(mintAddress)) return jsonResponse(400, { error: "valid_solana_mintAddress_required" });

  const rpcUrl = Deno.env.get("SOLANA_RPC_URL");
  if (!rpcUrl) return jsonResponse(503, { error: "solana_rpc_not_configured" });

  try {
    const account = await rpc(rpcUrl, "getAccountInfo", [mintAddress, { encoding: "base64", commitment: "confirmed" }]);
    const value = account?.value;
    if (!value) return jsonResponse(404, { error: "mint_account_not_found" });
    if (!TOKEN_PROGRAMS.has(value.owner)) return jsonResponse(422, { error: "unsupported_token_program" });
    const encoded = Array.isArray(value.data) ? value.data[0] : null;
    if (typeof encoded !== "string") return jsonResponse(502, { error: "mint_account_data_unavailable" });

    const authorities = decodeMintAuthorities(encoded);
    const [largest, supply] = await Promise.all([
      rpc(rpcUrl, "getTokenLargestAccounts", [mintAddress, { commitment: "confirmed" }]),
      rpc(rpcUrl, "getTokenSupply", [mintAddress, { commitment: "confirmed" }])
    ]);
    const supplyRaw = supply?.value?.amount;
    const largestAccounts = Array.isArray(largest?.value) ? largest.value : [];
    const validSupply = typeof supplyRaw === "string" && /^\\d+$/.test(supplyRaw);
    const largestTenAmount = largestAccounts.slice(0, 10).reduce((sum: bigint, item: any) => {
      const raw = item?.amount;
      return typeof raw === "string" && /^\\d+$/.test(raw) ? sum + BigInt(raw) : sum;
    }, 0n);
    const supplyAmount = validSupply ? BigInt(supplyRaw) : 0n;
    // Use integer arithmetic to avoid precision loss on large raw token supplies.
    const concentrationPct = supplyAmount > 0n
      ? Number((largestTenAmount * 10000n) / supplyAmount) / 100
      : null;

    return jsonResponse(200, {
      mintAddress,
      ...authorities,
      top10TokenAccountConcentrationPct: concentrationPct,
      largestTokenAccountCount: largestAccounts.length,
      liquidityLockedOrBurned: null,
      honeypotDetected: null,
      checkedAt: new Date().toISOString(),
      evidence: {
        mintAndFreezeAuthority: "read from on-chain mint account",
        concentration: "sum of largest token accounts divided by total supply; token accounts are not deduplicated by wallet owner",
        liquidityLock: "not verified",
        sellability: "not verified"
      },
      disclaimer: "Partial on-chain checks only. This is not a complete holder analysis, LP-lock verification, honeypot test, or trade approval."
    });
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "TimeoutError";
    return jsonResponse(timedOut ? 504 : 502, { error: timedOut ? "solana_rpc_timeout" : "solana_rpc_check_failed" });
  }
});
