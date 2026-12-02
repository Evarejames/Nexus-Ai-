import { describe, expect, it } from "vitest";
import {
  parseSolanaMintAccount,
  SPL_TOKEN_PROGRAM,
  TOKEN_2022_PROGRAM
} from "../src/core/solana-mint";

function mintData(mintOption: number, freezeOption: number): string {
  const bytes = new Uint8Array(82);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, mintOption, true);
  view.setUint32(46, freezeOption, true);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

describe("parseSolanaMintAccount", () => {
  it("recognizes both authorities revoked", () => {
    const result = parseSolanaMintAccount({
      owner: SPL_TOKEN_PROGRAM,
      data: [mintData(0, 0), "base64"]
    });
    expect(result.mintAuthorityRenounced).toMatchObject({ status: "known", value: true });
    expect(result.freezeAuthorityRenounced).toMatchObject({ status: "known", value: true });
  });

  it("detects active mint and freeze authorities", () => {
    const result = parseSolanaMintAccount({
      owner: TOKEN_2022_PROGRAM,
      data: [mintData(1, 1), "base64"]
    });
    expect(result.mintAuthorityRenounced).toMatchObject({ status: "known", value: false });
    expect(result.freezeAuthorityRenounced).toMatchObject({ status: "known", value: false });
  });

  it("fails closed for malformed or unsupported accounts", () => {
    const malformed = parseSolanaMintAccount({ owner: SPL_TOKEN_PROGRAM, data: ["AA==", "base64"] });
    const unsupported = parseSolanaMintAccount({ owner: "system", data: [mintData(0, 0), "base64"] });
    expect(malformed.mintAuthorityRenounced.status).toBe("unknown");
    expect(unsupported.freezeAuthorityRenounced.status).toBe("unknown");
  });
});
