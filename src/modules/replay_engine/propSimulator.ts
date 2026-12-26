import type { ReplayClosedPaperTrade } from './replayOrderEngine';

export interface PropChallengeConfig {
  accountSize: number;
  profitTargetPct: number; // e.g., 8% or 10%
  maxDailyLossPct: number; // e.g., 4% or 5%
  maxTotalLossPct: number; // e.g., 8% or 10%
  trailingDrawdown: boolean;
  minTradingDays: number;
}

export const DEFAULT_PROP_CONFIG: PropChallengeConfig = {
  accountSize: 100_000,
  profitTargetPct: 8,
  maxDailyLossPct: 5,
  maxTotalLossPct: 10,
  trailingDrawdown: false,
  minTradingDays: 4,
};

export interface PropChallengeStatus {
  state: 'ACTIVE' | 'PASSED' | 'FAILED';
  failReason: string | null;
  currentEquity: number;
  peakEquity: number;
  totalPnlUsd: number;
  totalPnlPct: number;
  dailyLossPctWorst: number;
  maxDrawdownPct: number;
  tradingDaysCount: number;
  progressToTargetPct: number;
}

/**
 * Evaluates closed Replay paper trades against configurable Prop-Firm Challenge rules.
 * Strictly deterministic; zero look-ahead.
 */
export function evaluatePropChallenge(
  closedTrades: readonly ReplayClosedPaperTrade[],
  priceScale: number,
  cfg: PropChallengeConfig,
): PropChallengeStatus {
  const div = 10 ** priceScale;
  const start = Math.max(100, cfg.accountSize);
  let eq = start;
  let peak = start;
  let worstDdPct = 0;
  let worstDailyPct = 0;
  const dailyMap = new Map<string, number>();
  const ordered = [...closedTrades].sort((a, b) => a.exitTsUtc - b.exitTsUtc);

  let state: PropChallengeStatus['state'] = 'ACTIVE';
  let failReason: string | null = null;

  for (const t of ordered) {
    const pnlUsd = t.netPnlScaled / div;
    eq += pnlUsd;
    if (eq > peak) peak = eq;
    const dayKey = new Date(t.exitTsUtc).toISOString().slice(0, 10);
    const dayPnl = (dailyMap.get(dayKey) ?? 0) + pnlUsd;
    dailyMap.set(dayKey, dayPnl);

    const dailyLossPct = dayPnl < 0 ? (-dayPnl / start) * 100 : 0;
    if (dailyLossPct > worstDailyPct) worstDailyPct = dailyLossPct;

    const ddRef = cfg.trailingDrawdown ? peak : start;
    const ddPct = eq < ddRef ? ((ddRef - eq) / start) * 100 : 0;
    if (ddPct > worstDdPct) worstDdPct = ddPct;

    if (state === 'ACTIVE') {
      if (dailyLossPct >= cfg.maxDailyLossPct) {
        state = 'FAILED';
        failReason = `Daily loss limit breached (${dailyLossPct.toFixed(2)}% ≥ ${cfg.maxDailyLossPct}%) on ${dayKey}`;
      } else if (ddPct >= cfg.maxTotalLossPct) {
        state = 'FAILED';
        failReason = `Max ${cfg.trailingDrawdown ? 'trailing ' : ''}drawdown breached (${ddPct.toFixed(2)}% ≥ ${cfg.maxTotalLossPct}%)`;
      }
    }
  }

  const totalPnlUsd = eq - start;
  const totalPnlPct = (totalPnlUsd / start) * 100;
  const tradingDaysCount = dailyMap.size;
  if (state === 'ACTIVE' && totalPnlPct >= cfg.profitTargetPct && tradingDaysCount >= cfg.minTradingDays) {
    state = 'PASSED';
  }
  const progressToTargetPct = Math.max(0, Math.min(100, (totalPnlPct / Math.max(0.1, cfg.profitTargetPct)) * 100));

  return {
    state,
    failReason,
    currentEquity: Math.round(eq * 100) / 100,
    peakEquity: Math.round(peak * 100) / 100,
    totalPnlUsd: Math.round(totalPnlUsd * 100) / 100,
    totalPnlPct: Math.round(totalPnlPct * 100) / 100,
    dailyLossPctWorst: Math.round(worstDailyPct * 100) / 100,
    maxDrawdownPct: Math.round(worstDdPct * 100) / 100,
    tradingDaysCount,
    progressToTargetPct: Math.round(progressToTargetPct * 10) / 10,
  };
}
