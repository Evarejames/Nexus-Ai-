import { describe, expect, it } from "vitest";
import {
  calculateCurrentDailyPnlUsd,
  closePaperPosition,
  DEFAULT_PAPER_CONFIG,
  markPaperPosition,
  openPaperPosition,
  type PaperPortfolio
} from "../src/core/paper-trading";

const portfolio: PaperPortfolio = {
  cashUsd: 100,
  startingBalanceUsd: 100,
  dailyPnlUsd: 0,
  positions: []
};

function request(overrides: Partial<Parameters<typeof openPaperPosition>[1]> = {}) {
  return {
    positionId: "paper-1",
    mintAddress: "So11111111111111111111111111111111111111112",
    referencePriceUsd: 10,
    stopPriceUsd: 9,
    takeProfitPriceUsd: 12,
    feeBps: 10,
    slippageBps: 20,
    riskAssessmentStatus: "PASS" as const,
    now: new Date("2026-12-02T12:00:00.000Z"),
    ...overrides
  };
}

describe("paper trading engine", () => {
  it("rejects any order unless the deterministic risk gate returns PASS", () => {
    const result = openPaperPosition(portfolio, request({ riskAssessmentStatus: "BLOCKED" }));
    expect(result).toEqual({
      ok: false,
      reason: "Risk engine did not return PASS; paper order rejected"
    });
  });

  it("rejects configuration that attempts to exceed hard risk limits", () => {
    const result = openPaperPosition(portfolio, request(), {
      riskPerTradePct: 0.05,
      maxOpenPositions: 10,
      maxDailyLossPct: 0.20,
      maxTokenExposurePct: 0.50
    });
    expect(result).toEqual({
      ok: false,
      reason: "Paper risk configuration exceeds the hard safety limits"
    });
  });

  it("sizes a long position within the risk and token exposure limits and includes costs", () => {
    const result = openPaperPosition(portfolio, request());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.position.entryPriceUsd).toBeGreaterThan(10);
    expect(result.position.entryNotionalUsd).toBeLessThanOrEqual(10);
    expect(result.estimatedStopLossUsd).toBeLessThanOrEqual(result.riskBudgetUsd);
    expect(result.position.entryFeeUsd).toBeGreaterThan(0);
    expect(result.portfolio.cashUsd).toBeLessThan(100);
    expect(result.portfolio.positions).toHaveLength(1);
  });

  it("rejects invalid long stop/target geometry", () => {
    const result = openPaperPosition(portfolio, request({ stopPriceUsd: 11 }));
    expect(result.ok).toBe(false);
  });

  it("enforces the open-position and daily-loss limits", () => {
    const onePosition = openPaperPosition(portfolio, request());
    if (!onePosition.ok) throw new Error("Expected first position to open");
    const twoPositions = openPaperPosition(
      onePosition.portfolio,
      request({ positionId: "paper-2", mintAddress: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" })
    );
    expect(twoPositions.ok).toBe(true);
    if (!twoPositions.ok) return;
    const third = openPaperPosition(
      twoPositions.portfolio,
      request({ positionId: "paper-3", mintAddress: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" })
    );
    expect(third.ok).toBe(false);

    const lossLimited = openPaperPosition(
      { ...portfolio, dailyPnlUsd: -2 },
      request(),
      DEFAULT_PAPER_CONFIG
    );
    expect(lossLimited.ok).toBe(false);
  });

  it("includes unrealized losses and planned stop risk in the daily loss guard", () => {
    const opened = openPaperPosition(portfolio, request());
    if (!opened.ok) throw new Error("Expected position to open");
    const markedDown = markPaperPosition(opened.portfolio, "paper-1", 5);
    expect(calculateCurrentDailyPnlUsd(markedDown)).toBeLessThan(-2);
    const blocked = openPaperPosition(
      markedDown,
      request({ positionId: "paper-2", mintAddress: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" })
    );
    expect(blocked.ok).toBe(false);
  });

  it("closes a paper position and accounts for entry fee, exit fee and slippage", () => {
    const opened = openPaperPosition(portfolio, request());
    if (!opened.ok) throw new Error("Expected position to open");
    const closed = closePaperPosition(opened.portfolio, "paper-1", 11, 10, 20, new Date("2026-12-02T12:05:00.000Z"));
    expect(closed.ok).toBe(true);
    if (!closed.ok) return;

    expect(closed.exitPriceUsd).toBeLessThan(11);
    expect(closed.exitFeeUsd).toBeGreaterThan(0);
    expect(closed.netPnlUsd).toBeGreaterThan(0);
    expect(closed.portfolio.positions).toHaveLength(0);
    expect(closed.portfolio.dailyPnlUsd).toBeCloseTo(closed.netPnlUsd);
  });
});
