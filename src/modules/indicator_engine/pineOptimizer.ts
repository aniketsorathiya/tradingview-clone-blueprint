import type { CandleRecord, ExecutionCostConfig } from '../../contracts';
import { runPineScript } from './pineVm';

export interface OptimizationRow {
  fast: number;
  slow: number;
  isTrades: number;
  isWinRate: number;
  isNetPnlScaled: number;
  oosTrades: number;
  oosWinRate: number;
  oosNetPnlScaled: number;
  overfitWarning: boolean;
}

/**
 * Grid-search optimizer for EMA/SMA length pairs inside Pine script with strict
 * 70% In-Sample / 30% Out-of-Sample split to expose overfitting honestly.
 */
export function optimizePineStrategy(
  source: string,
  candles: readonly CandleRecord[],
  costs: ExecutionCostConfig,
  fastValues: readonly number[] = [5, 7, 9, 12, 15],
  slowValues: readonly number[] = [18, 21, 26, 34, 50],
): OptimizationRow[] {
  if (candles.length < 40) return [];
  const splitIdx = Math.floor(candles.length * 0.7);
  const isCandles = candles.slice(0, splitIdx);
  const oosCandles = candles.slice(splitIdx);
  const rows: OptimizationRow[] = [];

  for (const fast of fastValues) {
    for (const slow of slowValues) {
      if (fast >= slow) continue;
      const patched = patchFastSlow(source, fast, slow);
      const isRes = runPineScript('opt_is', patched, isCandles, costs);
      const oosRes = runPineScript('opt_oos', patched, oosCandles, costs);
      if (isRes.error || oosRes.error) continue;
      const overfitWarning =
        isRes.metrics.netPnlScaled > 0 && oosRes.metrics.netPnlScaled < 0;
      rows.push({
        fast,
        slow,
        isTrades: isRes.metrics.tradeCount,
        isWinRate: isRes.metrics.winRatePct,
        isNetPnlScaled: isRes.metrics.netPnlScaled,
        oosTrades: oosRes.metrics.tradeCount,
        oosWinRate: oosRes.metrics.winRatePct,
        oosNetPnlScaled: oosRes.metrics.netPnlScaled,
        overfitWarning,
      });
    }
  }
  rows.sort((a, b) => b.oosNetPnlScaled - a.oosNetPnlScaled || b.isNetPnlScaled - a.isNetPnlScaled);
  return rows.slice(0, 12);
}

export function patchFastSlow(source: string, fast: number, slow: number): string {
  return source
    .replace(/(fast\s*=\s*ta\.(?:ema|sma|wma)\([^,]+,\s*)\d+(\s*\))/, `$1${fast}$2`)
    .replace(/(slow\s*=\s*ta\.(?:ema|sma|wma)\([^,]+,\s*)\d+(\s*\))/, `$1${slow}$2`);
}
