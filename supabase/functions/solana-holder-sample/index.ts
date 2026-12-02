const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const MINT_PATTERN = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

type RpcEnvelope<T> = { result?: T; error?: { code?: number; message?: string } };
type RpcContext = { slot?: number };
type LargestAccount = { address: string; amount: string; decimals?: number };
type AccountInfo = { owner?: string; data?: [string, string] } | null;

function respond(status: number, payload: Record<string, unknown>): Response {
  return new Response(JSON.stringify(payload), { status, headers: corsHeaders });
}

async function rpc<T>(url: string, method: string, params: unknown[], id: string): Promise<{ result: T; slot: number | null }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    signal: AbortSignal.timeout(8_000),
  });
  if (response.status === 429) throw new Error("RPC_RATE_LIMITED");
  if (!response.ok) throw new Error("RPC_HTTP_ERROR");
  const payload = await response.json() as RpcEnvelope<{ context?: RpcContext } & Record<string, unknown>>;
  if (payload.error || !payload.result) throw new Error("RPC_RESPONSE_ERROR");
  const result = payload.result as { context?: RpcContext };
  return { result: payload.result as T, slot: typeof result.context?.slot === "number" ? result.context.slot : null };
}

function parseOwner(account: AccountInfo): string | null {
  if (!account || (account.owner !== TOKEN_PROGRAM && account.owner !== TOKEN_2022_PROGRAM) ||
      !Array.isArray(account.data) || typeof account.data[0] !== "string" || account.data[1] !== "base64") return null;
  try {
    const binary = atob(account.data[0]);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    // Standard SPL account base layout is 165 bytes. Token-2022 extensions
    // follow this base layout, but nonstandard/short accounts remain unknown.
    if (bytes.length < 165) return null;
    let n = 0n;
    const ownerBytes = bytes.slice(32, 64);
    for (const byte of ownerBytes) n = (n << 8n) | BigInt(byte);
    let encoded = "";
    while (n > 0n) {
      const remainder = Number(n % 58n);
      encoded = BASE58[remainder] + encoded;
      n /= 58n;
    }
    for (const byte of ownerBytes) {
      if (byte !== 0) break;
      encoded = "1" + encoded;
    }
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(encoded) ? encoded : null;
  } catch {
    return null;
  }
}

function safeAmount(value: unknown): bigint | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  try { return BigInt(value); } catch { return null; }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond(405, { error: "method_not_allowed" });

  let body: unknown;
  try { body = await request.json(); } catch { return respond(400, { error: "invalid_json" }); }
  const mintAddress = typeof body === "object" && body !== null && "mintAddress" in body
    ? (body as { mintAddress?: unknown }).mintAddress : null;
  if (typeof mintAddress !== "string" || !MINT_PATTERN.test(mintAddress)) {
    return respond(400, { error: "invalid_solana_mint_address" });
  }

  const rpcUrl = Deno.env.get("SOLANA_RPC_URL") || "https://api.mainnet-beta.solana.com";
  const observedAt = new Date().toISOString();

  try {
    const [supplyResponse, largestResponse] = await Promise.all([
      rpc<{ value?: { amount?: string; decimals?: number } }>(rpcUrl, "getTokenSupply",
        [mintAddress, { commitment: "confirmed" }], "nexus-supply"),
      rpc<{ value?: LargestAccount[] }>(rpcUrl, "getTokenLargestAccounts",
        [mintAddress, { commitment: "confirmed" }], "nexus-largest"),
    ]);

    const totalSupply = safeAmount(supplyResponse.result.value?.amount);
    const largest = Array.isArray(largestResponse.result.value) ? largestResponse.result.value.slice(0, 20) : [];
    if (totalSupply === null || totalSupply <= 0n || largest.length === 0) {
      return respond(200, {
        mintAddress, status: "unknown", reason: "token_supply_or_largest_account_sample_unavailable",
        sampledTokenAccounts: largest.length, resolvedTokenAccounts: 0,
        sampledSupplyPct: null, top10SampledOwnerSupplyPct: null, top10HolderPct: null,
        ownerBalances: [], observedAt, supplySlot: supplyResponse.slot, largestAccountsSlot: largestResponse.slot,
      });
    }

    const addresses = largest.map((account) => account.address);
    const minContextSlot = Math.max(supplyResponse.slot ?? 0, largestResponse.slot ?? 0);
    const accountResponse = await rpc<{ value?: AccountInfo[] }>(rpcUrl, "getMultipleAccounts", [
      addresses,
      { encoding: "base64", commitment: "confirmed", ...(minContextSlot > 0 ? { minContextSlot } : {}) },
    ], "nexus-account-owners");

    const accounts = Array.isArray(accountResponse.result.value) ? accountResponse.result.value : [];
    const ownerBalances = new Map<string, bigint>();
    let sampledTotal = 0n;
    let resolvedCount = 0;
    const pct = (amount: bigint) => Number((amount * 1_000_000n) / totalSupply) / 10_000;

    for (let index = 0; index < largest.length; index += 1) {
      const amount = safeAmount(largest[index].amount);
      if (amount === null) continue;
      sampledTotal += amount;
      const owner = parseOwner(accounts[index] ?? null);
      if (!owner) continue;
      ownerBalances.set(owner, (ownerBalances.get(owner) ?? 0n) + amount);
      resolvedCount += 1;
    }

    const owners = [...ownerBalances.entries()]
      .sort((a, b) => a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1] > b[1] ? -1 : 1)
      .map(([owner, amount]) => ({ owner, rawAmount: amount.toString(), sampledSupplyPct: pct(amount) }));
    const top10Sampled = [...ownerBalances.values()]
      .sort((a, b) => a === b ? 0 : a > b ? -1 : 1)
      .slice(0, 10).reduce((sum, amount) => sum + amount, 0n);
    const ownerResolutionStatus = resolvedCount === largest.length
      ? "complete" : resolvedCount > 0 ? "partial" : "none";

    return respond(200, {
      mintAddress, status: resolvedCount > 0 ? "known" : "unknown",
      reason: resolvedCount === 0 ? "no_token_account_owners_resolved" : undefined,
      sampledTokenAccounts: largest.length,
      resolvedTokenAccounts: resolvedCount,
      ownerResolutionStatus,
      sampledSupplyPct: pct(sampledTotal),
      top10SampledOwnerSupplyPct: resolvedCount > 0 ? pct(top10Sampled) : null,
      // Deliberately null: the largest-account RPC sample cannot enumerate
      // every token account belonging to each owner wallet.
      top10HolderPct: null,
      ownerBalances: owners,
      source: "Solana mainnet RPC",
      commitment: "confirmed",
      supplySlot: supplyResponse.slot,
      largestAccountsSlot: largestResponse.slot,
      ownerAccountsSlot: accountResponse.slot,
      observedAt,
      limitations: [
        "Only the largest token-account sample is included; each wallet may own additional token accounts outside this sample.",
        "This is not true top-10 wallet concentration and must not feed the risk gate.",
        "LP, treasury, burn, exchange and program-owned wallets are not classified or excluded.",
        "Token-2022 extensions are not fully decoded; only the standard base owner field is read.",
        "RPC calls are separate snapshots; minContextSlot prevents the owner lookup from using an older context than the first two responses when slots are available.",
      ],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "RPC_REQUEST_FAILED";
    if (message === "RPC_RATE_LIMITED") return respond(503, { error: "solana_rpc_rate_limited", retryable: true });
    if (error instanceof Error && error.name === "TimeoutError") return respond(504, { error: "solana_rpc_timeout", retryable: true });
    return respond(502, { error: "solana_rpc_unavailable", retryable: true });
  }
});
