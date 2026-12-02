/**
 * Partial holder concentration evidence from getTokenLargestAccounts plus
 * getMultipleAccounts. Never promotes a largest-account sample to true wallet
 * concentration because a wallet may own accounts outside the returned sample.
 */
export interface LargestTokenAccount { address: string; amount: string; uiAmount?: number | null; }
export interface TokenAccountOwner { address: string; owner: string; }
export interface HolderSample {
  status: "known" | "unknown"; reason?: string; sampledTokenAccounts: number;
  resolvedTokenAccounts: number; sampledSupplyPct: number | null;
  top10SampledOwnerSupplyPct: number | null; top10HolderPct: null;
  ownerBalances: Array<{ owner: string; rawAmount: string; sampledSupplyPct: number }>;
  limitations: string[];
}
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function safeBigInt(value: string): bigint | null {
  if (!/^\d+$/.test(value)) return null;
  try { return BigInt(value); } catch { return null; }
}
/** Extract owner pubkey from the SPL token-account base layout (bytes 32..63). */
export function parseTokenAccountOwner(data: unknown): string | null {
  if (!Array.isArray(data) || typeof data[0] !== "string" || (data[1] !== "base64" && data[1] !== undefined)) return null;
  try {
    const binary = atob(data[0]);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    if (bytes.length < 165) return null;
    const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    let n = 0n;
    for (const byte of bytes.slice(32, 64)) n = (n << 8n) | BigInt(byte);
    let encoded = "";
    while (n > 0n) { const remainder = Number(n % 58n); encoded = alphabet[remainder] + encoded; n /= 58n; }
    for (const byte of bytes.slice(32, 64)) { if (byte !== 0) break; encoded = "1" + encoded; }
    return BASE58.test(encoded) ? encoded : null;
  } catch { return null; }
}
/** totalSupply is the raw integer amount from getTokenSupply, never uiAmount. */
export function summarizeLargestHolderSample(largestAccounts: LargestTokenAccount[], resolvedOwners: TokenAccountOwner[], totalSupply: string): HolderSample {
  const supply = safeBigInt(totalSupply);
  const unknown = (reason: string): HolderSample => ({ status: "unknown", reason, sampledTokenAccounts: largestAccounts.length, resolvedTokenAccounts: 0, sampledSupplyPct: null, top10SampledOwnerSupplyPct: null, top10HolderPct: null, ownerBalances: [], limitations: ["This sample cannot establish true top-10 wallet concentration."] });
  if (!supply || supply <= 0n) return unknown("total token supply is missing or invalid");
  if (largestAccounts.length === 0) return unknown("largest token-account sample is empty");
  const ownerByAccount = new Map(resolvedOwners.map((item) => [item.address, item.owner]));
  const balances = new Map<string, bigint>();
  let sampledTotal = 0n;\n  let resolvedCount = 0;
  for (const account of largestAccounts) {
    const amount = safeBigInt(account.amount);
    if (amount === null) continue;
    sampledTotal += amount;
    const owner = ownerByAccount.get(account.address);
    if (!owner || !BASE58.test(owner)) continue;
    balances.set(owner, (balances.get(owner) ?? 0n) + amount);\n    resolvedCount += 1;
  }
  const pct = (amount: bigint) => Number((amount * 1_000_000n) / supply) / 10_000;
  const owners = [...balances.entries()].sort((a,b) => a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1] > b[1] ? -1 : 1).map(([owner, amount]) => ({ owner, rawAmount: amount.toString(), sampledSupplyPct: pct(amount) }));
  const top10Total = [...balances.values()].sort((a,b) => a === b ? 0 : a > b ? -1 : 1).slice(0,10).reduce((sum, amount) => sum + amount, 0n);
  return { status: "known", sampledTokenAccounts: largestAccounts.length, resolvedTokenAccounts: resolvedCount, sampledSupplyPct: pct(sampledTotal), top10SampledOwnerSupplyPct: pct(top10Total), top10HolderPct: null, ownerBalances: owners, limitations: ["Only the RPC largest-account sample is included; additional accounts owned by these wallets may be missing.", "This is not true top-10 wallet concentration and must not feed the risk gate.", "LP, treasury, burn, exchange and program-owned wallets are not classified or excluded.", "Token-2022 account extensions and nonstandard account layouts require separate validation."] };
}