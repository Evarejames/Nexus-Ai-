import type { SignalAssessment } from "./signal-engine";

export type PaperSignal = Pick<SignalAssessment, "status" | "observedAt" | "expiresAt">;
export interface PaperAccount {
  equityUsd: number;
  openPositions: PaperPosition[];
  killSwitchEnabled: boolean;
}
export interface PaperPosition {
  id: string;
  mintAddress: string;
  quantity: number;
  entryPriceUsd: number;
  stopLossUsd: number;
  takeProfitUsd: number;
  entryNotionalUsd: number;
  entryFeeUsd: number;
  openedAt: string;
}
export interface PaperExecutionConfig {
  riskPerTradePct: number;
  maxTotalExposurePct: number;
  maxOpenPositions: number;
  feeBps: number;
  slippageBps: number;
  spreadBps: number;
  minimumRewardRisk: number;
  maxSignalAgeMs: number;
}
export const DEFAULT_PAPER_CONFIG: PaperExecutionConfig = {
  riskPerTradePct: 0.5,
  maxTotalExposurePct: 20,
  maxOpenPositions: 3,
  feeBps: 100,
  slippageBps: 50,
  spreadBps: 30,
  minimumRewardRisk: 2,
  maxSignalAgeMs: 90_000
};

export interface OpenPaperPositionInput {
  signal: PaperSignal;
  mintAddress: string;
  markPriceUsd: number;
  stopLossUsd: number;
  takeProfitUsd: number;
  account: PaperAccount;
  now?: Date;
  config?: PaperExecutionConfig;
}
export type OpenPaperPositionResult =
  | { ok: true; account: PaperAccount; position: PaperPosition; estimatedRiskUsd: number; estimatedEntryCostUsd: number }
  | { ok: false; reason: string };

function finitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}
function roundUsd(value: number): number {
  return Math.round((value + Number.EPSILON) * 1e8) / 1e8;
}

/**
 * Long-only simulated execution. Uses conservative buy-side spread/slippage,
 * charges an entry fee, and never calls a broker or signs a transaction.
 */
export function openPaperPosition(input: OpenPaperPositionInput): OpenPaperPositionResult {
  const now = input.now ?? new Date();
  const config = input.config ?? DEFAULT_PAPER_CONFIG;
  const { account } = input;
  if (!Number.isFinite(now.getTime())) return { ok: false, reason: "invalid_clock" };
  if (input.signal.status !== "PAPER_ELIGIBLE") return { ok: false, reason: "signal_not_paper_eligible" };
  const expiresAt = Date.parse(input.signal.expiresAt);
  const observedAt = Date.parse(input.signal.observedAt);
  const signalAgeMs = now.getTime() - observedAt;
  if (!Number.isFinite(expiresAt) || !Number.isFinite(observedAt) || signalAgeMs < 0 || signalAgeMs > config.maxSignalAgeMs || expiresAt < now.getTime() || expiresAt - now.getTime() > config.maxSignalAgeMs) {
    return { ok: false, reason: "signal_expired_or_invalid" };
  }
  if (account.killSwitchEnabled) return { ok: false, reason: "kill_switch_enabled" };
  if (!finitePositive(account.equityUsd)) return { ok: false, reason: "invalid_account_equity" };
  if (!Array.isArray(account.openPositions)) return { ok: false, reason: "invalid_position_ledger" };
  if (account.openPositions.length >= config.maxOpenPositions) return { ok: false, reason: "max_open_positions_reached" };
  if (!input.mintAddress.trim() || !finitePositive(input.markPriceUsd) || !finitePositive(input.stopLossUsd) || !finitePositive(input.takeProfitUsd)) {
    return { ok: false, reason: "invalid_order_prices_or_mint" };
  }
  if (input.stopLossUsd >= input.markPriceUsd || input.takeProfitUsd <= input.markPriceUsd) {
    return { ok: false, reason: "invalid_long_stop_or_target" };
  }
  const numericConfig = [config.riskPerTradePct, config.maxTotalExposurePct, config.feeBps, config.slippageBps, config.spreadBps, config.minimumRewardRisk, config.maxSignalAgeMs];
  if (numericConfig.some((value) => !Number.isFinite(value) || value < 0) ||
      config.riskPerTradePct <= 0 || config.maxTotalExposurePct <= 0 || config.maxOpenPositions < 1 ||
      config.riskPerTradePct > 100 || config.maxTotalExposurePct > 100) {
    return { ok: false, reason: "invalid_execution_config" };
  }
  if (account.openPositions.some((p) => !finitePositive(p.entryNotionalUsd) || !finitePositive(p.quantity))) {
    return { ok: false, reason: "invalid_existing_position" };
  }

  const buyCostFactor = 1 + (config.slippageBps + config.spreadBps / 2) / 10_000;
  const entryPriceUsd = input.markPriceUsd * buyCostFactor;
  const stopDistance = entryPriceUsd - input.stopLossUsd;
  const targetDistance = input.takeProfitUsd - entryPriceUsd;
  if (stopDistance <= 0 || targetDistance <= 0 || targetDistance / stopDistance < config.minimumRewardRisk) {
    return { ok: false, reason: "reward_risk_below_minimum" };
  }

  const riskBudgetUsd = account.equityUsd * config.riskPerTradePct / 100;
  const quantity = riskBudgetUsd / stopDistance;
  const entryNotionalUsd = quantity * entryPriceUsd;
  const entryFeeUsd = entryNotionalUsd * config.feeBps / 10_000;
  const totalExposureUsd = account.openPositions.reduce((sum, position) => sum + position.entryNotionalUsd, 0);
  const exposureLimitUsd = account.equityUsd * config.maxTotalExposurePct / 100;
  if (totalExposureUsd + entryNotionalUsd > exposureLimitUsd) return { ok: false, reason: "max_total_exposure_reached" };
  if (!Number.isFinite(quantity) || !Number.isFinite(entryFeeUsd) || entryNotionalUsd <= 0) {
    return { ok: false, reason: "order_size_not_finite" };
  }

  const position: PaperPosition = {
    id: `paper-${input.mintAddress}-${now.getTime()}`,
    mintAddress: input.mintAddress,
    quantity: roundUsd(quantity),
    entryPriceUsd: roundUsd(entryPriceUsd),
    stopLossUsd: input.stopLossUsd,
    takeProfitUsd: input.takeProfitUsd,
    entryNotionalUsd: roundUsd(entryNotionalUsd),
    entryFeeUsd: roundUsd(entryFeeUsd),
    openedAt: now.toISOString()
  };
  return {
    ok: true,
    account: { ...account, openPositions: [...account.openPositions, position] },
    position,
    estimatedRiskUsd: roundUsd(quantity * stopDistance + entryFeeUsd),
    estimatedEntryCostUsd: roundUsd(entryNotionalUsd + entryFeeUsd)
  };
}

export interface ClosePaperPositionResult {
  account: PaperAccount;
  realizedPnlUsd: number;
  exitPriceUsd: number;
  exitFeeUsd: number;
}

/** Closes a simulated long position with adverse spread/slippage and exit fee. */
export function closePaperPosition(
  account: PaperAccount,
  positionId: string,
  markPriceUsd: number,
  now = new Date(),
  config: PaperExecutionConfig = DEFAULT_PAPER_CONFIG
): ClosePaperPositionResult | null {
  if (!finitePositive(markPriceUsd) || !Number.isFinite(now.getTime())) return null;
  const index = account.openPositions.findIndex((position) => position.id === positionId);
  if (index < 0) return null;
  const position = account.openPositions[index];
  if (!position) return null;
  const sellFactor = 1 - (config.slippageBps + config.spreadBps / 2) / 10_000;
  if (sellFactor <= 0) return null;
  const exitPriceUsd = markPriceUsd * sellFactor;
  const exitNotionalUsd = position.quantity * exitPriceUsd;
  const exitFeeUsd = exitNotionalUsd * config.feeBps / 10_000;
  const realizedPnlUsd = exitNotionalUsd - exitFeeUsd - position.entryNotionalUsd - position.entryFeeUsd;
  const openPositions = account.openPositions.filter((_, i) => i !== index);
  return {
    account: { ...account, equityUsd: roundUsd(Math.max(0, account.equityUsd + realizedPnlUsd)), openPositions },
    realizedPnlUsd: roundUsd(realizedPnlUsd),
    exitPriceUsd: roundUsd(exitPriceUsd),
    exitFeeUsd: roundUsd(exitFeeUsd)
  };
}

/** Explicit emergency control; callers must persist this state separately. */
export function setPaperKillSwitch(account: PaperAccount, enabled: boolean): PaperAccount {
  return { ...account, killSwitchEnabled: enabled };
}
