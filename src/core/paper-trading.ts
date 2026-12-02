export interface PaperPosition {
  id: string;
  mintAddress: string;
  quantity: number;
  entryPriceUsd: number;
  markPriceUsd: number;
  entryNotionalUsd: number;
  feeBps: number;
  entryFeeUsd: number;
  stopPriceUsd: number;
  takeProfitPriceUsd: number;
  openedAt: string;
}

export interface PaperPortfolio {
  cashUsd: number;
  startingBalanceUsd: number;
  dailyPnlUsd: number;
  positions: PaperPosition[];
}

export interface PaperTradingConfig {
  riskPerTradePct: number;
  maxOpenPositions: number;
  maxDailyLossPct: number;
  maxTokenExposurePct: number;
}

export const DEFAULT_PAPER_CONFIG: PaperTradingConfig = {
  riskPerTradePct: 0.005,
  maxOpenPositions: 2,
  maxDailyLossPct: 0.02,
  maxTokenExposurePct: 0.10
};

export interface OpenPaperPositionRequest {
  positionId: string;
  mintAddress: string;
  referencePriceUsd: number;
  stopPriceUsd: number;
  takeProfitPriceUsd: number;
  feeBps: number;
  slippageBps: number;
  riskAssessmentStatus: "BLOCKED" | "REVIEW" | "PASS";
  now?: Date;
}

export type OpenPaperPositionResult =
  | { ok: true; portfolio: PaperPortfolio; position: PaperPosition; riskBudgetUsd: number; estimatedStopLossUsd: number }
  | { ok: false; reason: string };

export function calculateCurrentDailyPnlUsd(portfolio: PaperPortfolio): number {
  const unrealized = portfolio.positions.reduce((sum, position) => {
    const markedValue = position.markPriceUsd * position.quantity;
    const estimatedExitFee = markedValue * position.feeBps / 10_000;
    return sum + markedValue - position.entryNotionalUsd - position.entryFeeUsd - estimatedExitFee;
  }, 0);
  return portfolio.dailyPnlUsd + unrealized;
}

export function markPaperPosition(portfolio: PaperPortfolio, positionId: string, markPriceUsd: number): PaperPortfolio {
  if (!validPositive(markPriceUsd)) throw new Error("Mark price must be a finite positive number");
  if (!portfolio.positions.some(position => position.id === positionId)) throw new Error("Paper position not found");
  return {
    ...portfolio,
    positions: portfolio.positions.map(position => position.id === positionId ? { ...position, markPriceUsd } : position)
  };
}

function validPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

export function openPaperPosition(
  portfolio: PaperPortfolio,
  request: OpenPaperPositionRequest,
  config: PaperTradingConfig = DEFAULT_PAPER_CONFIG
): OpenPaperPositionResult {
  if (
    !Number.isFinite(config.riskPerTradePct) || config.riskPerTradePct <= 0 || config.riskPerTradePct > 0.01 ||
    !Number.isInteger(config.maxOpenPositions) || config.maxOpenPositions < 1 || config.maxOpenPositions > 2 ||
    !Number.isFinite(config.maxDailyLossPct) || config.maxDailyLossPct <= 0 || config.maxDailyLossPct > 0.02 ||
    !Number.isFinite(config.maxTokenExposurePct) || config.maxTokenExposurePct <= 0 || config.maxTokenExposurePct > 0.10
  ) {
    return { ok: false, reason: "Paper risk configuration exceeds the hard safety limits" };
  }
  if (request.riskAssessmentStatus !== "PASS") {
    return { ok: false, reason: "Risk engine did not return PASS; paper order rejected" };
  }
  if (!request.mintAddress.trim() || !request.positionId.trim()) {
    return { ok: false, reason: "Mint address and position ID are required" };
  }
  if (!validPositive(request.referencePriceUsd) || !validPositive(request.stopPriceUsd) || !validPositive(request.takeProfitPriceUsd)) {
    return { ok: false, reason: "Entry, stop and target prices must be finite positive numbers" };
  }
  if (request.stopPriceUsd >= request.referencePriceUsd || request.takeProfitPriceUsd <= request.referencePriceUsd) {
    return { ok: false, reason: "Long-only paper trades require stop below entry and target above entry" };
  }
  if (!Number.isFinite(request.feeBps) || request.feeBps < 0 || !Number.isFinite(request.slippageBps) || request.slippageBps < 0 || request.slippageBps >= 10_000) {
    return { ok: false, reason: "Fee and slippage assumptions are invalid" };
  }
  if (portfolio.positions.length >= config.maxOpenPositions) {
    return { ok: false, reason: `Maximum of ${config.maxOpenPositions} open positions reached` };
  }
  const currentDailyPnlUsd = calculateCurrentDailyPnlUsd(portfolio);
  const maxDailyLossUsd = portfolio.startingBalanceUsd * config.maxDailyLossPct;
  if (currentDailyPnlUsd <= -maxDailyLossUsd) {
    return { ok: false, reason: "Daily loss limit reached; new paper orders are disabled" };
  }
  if (!validPositive(portfolio.cashUsd) || !validPositive(portfolio.startingBalanceUsd)) {
    return { ok: false, reason: "Portfolio cash and starting balance must be positive" };
  }

  const feeRate = request.feeBps / 10_000;
  const slippageRate = request.slippageBps / 10_000;
  const entryPriceUsd = request.referencePriceUsd * (1 + slippageRate);
  const stopExitPriceUsd = request.stopPriceUsd * (1 - slippageRate);
  const riskPerUnitUsd = entryPriceUsd - stopExitPriceUsd + entryPriceUsd * feeRate + stopExitPriceUsd * feeRate;
  if (!validPositive(riskPerUnitUsd)) return { ok: false, reason: "Estimated stop-loss cost is invalid" };

  const equityUsd = portfolio.cashUsd + portfolio.positions.reduce((sum, p) => sum + p.markPriceUsd * p.quantity, 0);
  const riskBudgetUsd = equityUsd * config.riskPerTradePct;
  const riskSizedQuantity = riskBudgetUsd / riskPerUnitUsd;
  const totalExposureForMint = portfolio.positions
    .filter(p => p.mintAddress === request.mintAddress)
    .reduce((sum, p) => sum + p.markPriceUsd * p.quantity, 0);
  const tokenExposureCapacityUsd = Math.max(0, equityUsd * config.maxTokenExposurePct - totalExposureForMint);
  const cashCapacityUsd = portfolio.cashUsd / (1 + feeRate);
  const notionalUsd = Math.min(
    riskSizedQuantity * entryPriceUsd,
    tokenExposureCapacityUsd,
    cashCapacityUsd
  );

  if (!validPositive(notionalUsd)) return { ok: false, reason: "Insufficient cash or token exposure capacity" };

  const quantity = notionalUsd / entryPriceUsd;
  const entryFeeUsd = notionalUsd * feeRate;
  const estimatedStopLossUsd = quantity * riskPerUnitUsd;
  if (estimatedStopLossUsd > riskBudgetUsd + 1e-8) {
    return { ok: false, reason: "Calculated stop-loss risk exceeds the configured risk budget" };
  }

  if (currentDailyPnlUsd - estimatedStopLossUsd < -maxDailyLossUsd) {
    return { ok: false, reason: "This order could breach the remaining daily loss limit if its stop is hit" };
  }

  const position: PaperPosition = {
    id: request.positionId,
    mintAddress: request.mintAddress,
    quantity,
    entryPriceUsd,
    markPriceUsd: entryPriceUsd,
    entryNotionalUsd: notionalUsd,
    feeBps: request.feeBps,
    entryFeeUsd,
    stopPriceUsd: request.stopPriceUsd,
    takeProfitPriceUsd: request.takeProfitPriceUsd,
    openedAt: (request.now ?? new Date()).toISOString()
  };

  return {
    ok: true,
    portfolio: {
      ...portfolio,
      cashUsd: portfolio.cashUsd - notionalUsd - entryFeeUsd,
      positions: [...portfolio.positions, position]
    },
    position,
    riskBudgetUsd,
    estimatedStopLossUsd
  };
}

export type ClosePaperPositionResult =
  | { ok: true; portfolio: PaperPortfolio; closedPosition: PaperPosition; exitPriceUsd: number; exitFeeUsd: number; netPnlUsd: number }
  | { ok: false; reason: string };

export function closePaperPosition(
  portfolio: PaperPortfolio,
  positionId: string,
  referenceExitPriceUsd: number,
  feeBps: number,
  slippageBps: number,
  now = new Date()
): ClosePaperPositionResult {
  if (!validPositive(referenceExitPriceUsd)) return { ok: false, reason: "Exit price must be a finite positive number" };
  if (!Number.isFinite(feeBps) || feeBps < 0 || !Number.isFinite(slippageBps) || slippageBps < 0 || slippageBps >= 10_000) {
    return { ok: false, reason: "Fee and slippage assumptions are invalid" };
  }
  const index = portfolio.positions.findIndex(position => position.id === positionId);
  if (index < 0) return { ok: false, reason: "Paper position not found" };

  const closedPosition = portfolio.positions[index];
  if (!closedPosition) return { ok: false, reason: "Paper position not found" };
  const exitPriceUsd = referenceExitPriceUsd * (1 - slippageBps / 10_000);
  const exitNotionalUsd = closedPosition.quantity * exitPriceUsd;
  const exitFeeUsd = exitNotionalUsd * (feeBps / 10_000);
  const netPnlUsd = exitNotionalUsd - closedPosition.entryNotionalUsd - closedPosition.entryFeeUsd - exitFeeUsd;
  const positions = portfolio.positions.filter(position => position.id !== positionId);

  return {
    ok: true,
    portfolio: {
      ...portfolio,
      cashUsd: portfolio.cashUsd + exitNotionalUsd - exitFeeUsd,
      dailyPnlUsd: portfolio.dailyPnlUsd + netPnlUsd,
      positions
    },
    closedPosition,
    exitPriceUsd,
    exitFeeUsd,
    netPnlUsd
  };
}
