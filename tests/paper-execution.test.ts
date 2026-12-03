import { describe, expect, it } from "vitest";
import {
  closePaperPosition,
  DEFAULT_PAPER_CONFIG,
  openPaperPosition,
  setPaperKillSwitch,
  type PaperAccount,
  type PaperExecutionConfig
} from "../src/core/paper-execution";

const now = new Date("2026-12-03T12:00:00.000Z");
const signal = { status: "PAPER_ELIGIBLE" as const, observedAt: now.toISOString(), expiresAt: new Date(now.getTime() + 60_000).toISOString() };
const account: PaperAccount = { equityUsd: 10_000, openPositions: [], killSwitchEnabled: false };
const config: PaperExecutionConfig = { ...DEFAULT_PAPER_CONFIG, feeBps: 100, slippageBps: 50, spreadBps: 30 };

function order(overrides: Partial<Parameters<typeof openPaperPosition>[0]> = {}) {
  return openPaperPosition({
    signal, mintAddress: "So11111111111111111111111111111111111111112",
    markPriceUsd: 100, stopLossUsd: 95, takeProfitUsd: 112,
    account, now, config, ...overrides
  });
}

describe("paper execution", () => {
  it("only accepts PAPER_ELIGIBLE signals", () => {
    expect(order({ signal: { status: "WATCH", observedAt: signal.observedAt, expiresAt: signal.expiresAt } })).toMatchObject({ ok: false, reason: "signal_not_paper_eligible" });
  });
  it("rejects expired signals", () => {
    expect(order({ signal: { ...signal, expiresAt: new Date(now.getTime() - 1).toISOString() } })).toMatchObject({ ok: false, reason: "signal_expired_or_invalid" });
  });
  it("sizes quantity from equity risk and includes adverse entry costs", () => {
    const result = order();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.position.entryPriceUsd).toBeGreaterThan(100);
    expect(result.estimatedRiskUsd).toBeGreaterThan(50);
    expect(result.position.quantity).toBeGreaterThan(0);
  });
  it("rejects stale source observations even when expiry is extended", () => {\n    const stale = { ...signal, observedAt: new Date(now.getTime() - 120_000).toISOString(), expiresAt: new Date(now.getTime() + 60_000).toISOString() };\n    expect(order({ signal: stale })).toMatchObject({ ok: false, reason: "signal_expired_or_invalid" });\n  });\n  it("blocks entries when the kill switch is on", () => {
    expect(order({ account: setPaperKillSwitch(account, true) })).toMatchObject({ ok: false, reason: "kill_switch_enabled" });
  });
  it("blocks when max positions is reached", () => {
    const one = { id: "existing", mintAddress: "mint", quantity: 1, entryPriceUsd: 1, stopLossUsd: 0.9, takeProfitUsd: 1.2, entryNotionalUsd: 10, entryFeeUsd: 0.1, openedAt: now.toISOString() };
    expect(order({ account: { ...account, openPositions: [one] }, config: { ...config, maxOpenPositions: 1 } })).toMatchObject({ ok: false, reason: "max_open_positions_reached" });
  });
  it("blocks when total exposure would exceed the configured cap", () => {
    const existing = { id: "existing", mintAddress: "mint", quantity: 1, entryPriceUsd: 1, stopLossUsd: 0.9, takeProfitUsd: 1.2, entryNotionalUsd: 1990, entryFeeUsd: 0, openedAt: now.toISOString() };
    expect(order({ account: { ...account, openPositions: [existing] }, config: { ...config, riskPerTradePct: 1, maxTotalExposurePct: 20 } })).toMatchObject({ ok: false, reason: "max_total_exposure_reached" });
  });
  it("rejects a target below the minimum reward-to-risk ratio", () => {
    expect(order({ takeProfitUsd: 105 })).toMatchObject({ ok: false, reason: "reward_risk_below_minimum" });
  });
  it("charges exit costs and updates the in-memory ledger", () => {
    const opened = order();
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const closed = closePaperPosition(opened.account, opened.position.id, 110, now, config);
    expect(closed).not.toBeNull();
    expect(closed?.account.openPositions).toHaveLength(0);
    expect(closed?.exitFeeUsd).toBeGreaterThan(0);
    expect(closed?.realizedPnlUsd).toBeGreaterThan(0);
  });
  it("does not permit an invalid close price", () => {
    expect(closePaperPosition(account, "missing", 0, now, config)).toBeNull();
  });
});
