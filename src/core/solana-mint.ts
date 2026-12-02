import type { Evidence } from "./risk";

export const SPL_TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export interface SolanaMintAccountInfo {
  owner?: unknown;
  data?: unknown;
}

export interface MintAuthorityEvidence {
  mintAuthorityRenounced: Evidence<boolean>;
  freezeAuthorityRenounced: Evidence<boolean>;
}

/**
 * Parse the stable 82-byte SPL mint base layout from a Solana getAccountInfo
 * response. This verifies authority option flags only; it is not a token audit.
 */
export function parseSolanaMintAccount(
  account: SolanaMintAccountInfo | null,
  observedAt = new Date()
): MintAuthorityEvidence {
  const unknown = (reason: string): Evidence<boolean> => ({ status: "unknown", reason });
  const unavailable = unknown("mint account is missing or malformed");

  if (!account || !Number.isFinite(observedAt.getTime())) {
    return {
      mintAuthorityRenounced: unavailable,
      freezeAuthorityRenounced: unavailable
    };
  }

  if (account.owner !== SPL_TOKEN_PROGRAM && account.owner !== TOKEN_2022_PROGRAM) {
    const unsupported = unknown("account owner is not a recognized SPL Token program");
    return { mintAuthorityRenounced: unsupported, freezeAuthorityRenounced: unsupported };
  }

  if (
    !Array.isArray(account.data) ||
    typeof account.data[0] !== "string" ||
    (account.data[1] !== "base64" && account.data[1] !== undefined)
  ) {
    return { mintAuthorityRenounced: unavailable, freezeAuthorityRenounced: unavailable };
  }

  try {
    const binary = atob(account.data[0]);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    if (bytes.length < 82) {
      return { mintAuthorityRenounced: unavailable, freezeAuthorityRenounced: unavailable };
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const mintOption = view.getUint32(0, true);
    const freezeOption = view.getUint32(46, true);
    if (![0, 1].includes(mintOption) || ![0, 1].includes(freezeOption)) {
      return { mintAuthorityRenounced: unavailable, freezeAuthorityRenounced: unavailable };
    }

    const observed = observedAt.toISOString();
    return {
      mintAuthorityRenounced: { status: "known", value: mintOption === 0, observedAt: observed },
      freezeAuthorityRenounced: { status: "known", value: freezeOption === 0, observedAt: observed }
    };
  } catch {
    return { mintAuthorityRenounced: unavailable, freezeAuthorityRenounced: unavailable };
  }
}
