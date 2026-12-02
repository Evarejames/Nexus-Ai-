import { describe, expect, it } from "vitest";
import { parseTokenAccountOwner, summarizeLargestHolderSample } from "../src/core/solana-holders";

function tokenAccountData(ownerBytes = new Uint8Array(32).fill(0)): string {
  const bytes = new Uint8Array(165);
  bytes.set(ownerBytes, 32);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

describe("Solana holder sample", () => {
  it("parses the owner field from an SPL token account", () => {
    expect(parseTokenAccountOwner([tokenAccountData(), "base64"])).toBe("11111111111111111111111111111111");
  });

  it("aggregates multiple sampled token accounts belonging to one wallet", () => {
    const owner = "11111111111111111111111111111111";
    const result = summarizeLargestHolderSample(
      [{ address: "account-a", amount: "400" }, { address: "account-b", amount: "300" }, { address: "account-c", amount: "100" }],
      [{ address: "account-a", owner }, { address: "account-b", owner }, { address: "account-c", owner }],
      "1000"
    );
    expect(result.status).toBe("known");
    expect(result.ownerBalances).toHaveLength(1);
    expect(result.ownerBalances[0]).toMatchObject({ owner, rawAmount: "700", sampledSupplyPct: 70 });
    expect(result.sampledSupplyPct).toBe(80);
    // This must remain null: top RPC token accounts are not all wallet accounts.
    expect(result.top10HolderPct).toBeNull();
  });

  it("does not claim known concentration when total supply is invalid", () => {
    const result = summarizeLargestHolderSample([{ address: "a", amount: "10" }], [], "0");
    expect(result.status).toBe("unknown");
    expect(result.top10HolderPct).toBeNull();
  });

  it("returns null for malformed token account data", () => {
    expect(parseTokenAccountOwner(["AA==", "base64"])).toBeNull();
  });
});
