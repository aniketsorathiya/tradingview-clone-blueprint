import type { CandleRecord, Timeframe } from '../../contracts';
import { aggregateCandles, calendarForSymbol } from '../data_layer/marketDataEngine';
import { calcEMA, calcRSI, calcSupertrend } from './builtins';

export type SignalBias = 'BULL' | 'BEAR' | 'NEUTRAL' | 'N/A';

export interface MtfMatrixRow {
  timeframe: Timeframe;
  bars: number;
  emaCross: SignalBias;
  rsiState: SignalBias;
  rsiValue: number | null;
  supertrend: SignalBias;
  structure: SignalBias;
}

const DEFAULT_MTF_TFS: readonly Timeframe[] = ['5m', '15m', '1h', '4h', '1d'];

function latestNumber(arr: readonly (number | null)[]): number | null {
  for (let i = arr.length - 1; i >= 0; i--) {
    const v = arr[i];
    if (v !== null && v !== undefined && Number.isFinite(v)) return v;
  }
  return null;
}

/**
 * Evaluates EMA 9/21, RSI(14), Supertrend, and close-vs-prior-swing structure across multiple timeframes
 * strictly from closed bars inside the provided candle slice (safe inside Replay VisibleDataWindow).
 */
export function computeMtfTrendMatrix(
  baseCandles: readonly CandleRecord[],
  symbol: string,
  timeframes: readonly Timeframe[] = DEFAULT_MTF_TFS,
): MtfMatrixRow[] {
  const cal = calendarForSymbol(symbol);
  return timeframes.map((tf) => {
    let bars: readonly CandleRecord[] = baseCandles;
    if (baseCandles.length > 0 && baseCandles[0]!.timeframe !== tf) {
      try {
        bars = aggregateCandles(baseCandles, tf, cal).filter((b) => b.is_closed || b.quality_flag !== 'partial_bar');
      } catch {
        return {
          timeframe: tf,
          bars: 0,
          emaCross: 'N/A',
          rsiState: 'N/A',
          rsiValue: null,
          supertrend: 'N/A',
          structure: 'N/A',
        };
      }
    }
    if (bars.length < 22) {
      return {
        timeframe: tf,
        bars: bars.length,
        emaCross: 'N/A',
        rsiState: 'N/A',
        rsiValue: null,
        supertrend: 'N/A',
        structure: 'N/A',
      };
    }
    const closes = bars.map((b) => b.close);
    const e9 = latestNumber(calcEMA(closes, 9));
    const e21 = latestNumber(calcEMA(closes, 21));
    const emaCross: SignalBias = e9 === null || e21 === null ? 'N/A' : e9 > e21 ? 'BULL' : e9 < e21 ? 'BEAR' : 'NEUTRAL';

    const rsiVal = latestNumber(calcRSI(closes, 14));
    const rsiState: SignalBias =
      rsiVal === null ? 'N/A' : rsiVal >= 55 ? 'BULL' : rsiVal <= 45 ? 'BEAR' : 'NEUTRAL';

    const st = calcSupertrend(bars, 10, 3);
    const lastDir = st.direction[st.direction.length - 1];
    const supertrend: SignalBias = lastDir === 1 ? 'BULL' : lastDir === -1 ? 'BEAR' : 'N/A';

    const lastClose = closes[closes.length - 1]!;
    const lookback = bars.slice(-20, -1);
    const prevHi = Math.max(...lookback.map((b) => b.high));
    const prevLo = Math.min(...lookback.map((b) => b.low));
    const structure: SignalBias = lastClose >= prevHi ? 'BULL' : lastClose <= prevLo ? 'BEAR' : 'NEUTRAL';

    return {
      timeframe: tf,
      bars: bars.length,
      emaCross,
      rsiState,
      rsiValue: rsiVal !== null ? Math.round(rsiVal * 10) / 10 : null,
      supertrend,
      structure,
    };
  });
}
