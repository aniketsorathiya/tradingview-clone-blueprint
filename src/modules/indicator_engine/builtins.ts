import type { CandleRecord } from '../../contracts';

/**
 * 15 Verified Built-in Indicators (all run strictly over immutable VisibleDataWindow candles).
 * Uses null for warm-up bars — NEVER fabricates early indicator values!
 */

export type NullableSeries = (number | null)[];

export function calcSMA(values: readonly (number | null)[], period: number): NullableSeries {
  const out: NullableSeries = new Array(values.length).fill(null);
  if (period <= 0) return out;
  let sum = 0;
  let valid = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== null && v !== undefined && Number.isFinite(v)) {
      sum += v;
      valid += 1;
    } else {
      sum = 0;
      valid = 0;
      continue;
    }
    if (valid > period) {
      const drop = values[i - period];
      if (drop !== null && drop !== undefined) sum -= drop;
      valid = period;
    }
    if (valid === period) out[i] = sum / period;
  }
  return out;
}

export function calcEMA(values: readonly (number | null)[], period: number): NullableSeries {
  const out: NullableSeries = new Array(values.length).fill(null);
  if (period <= 0) return out;
  const k = 2 / (period + 1);
  let seedSum = 0;
  let seedCount = 0;
  let prevEma: number | null = null;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || v === undefined || !Number.isFinite(v)) continue;
    if (prevEma === null) {
      seedSum += v;
      seedCount += 1;
      if (seedCount === period) {
        prevEma = seedSum / period;
        out[i] = prevEma;
      }
    } else {
      prevEma = (v - prevEma) * k + prevEma;
      out[i] = prevEma;
    }
  }
  return out;
}

export function calcWMA(values: readonly number[], period: number): NullableSeries {
  const out: NullableSeries = new Array(values.length).fill(null);
  if (period <= 0) return out;
  const denom = (period * (period + 1)) / 2;
  for (let i = period - 1; i < values.length; i++) {
    let weighted = 0;
    for (let j = 0; j < period; j++) {
      weighted += values[i - period + 1 + j]! * (j + 1);
    }
    out[i] = weighted / denom;
  }
  return out;
}

/** Wilder's RSI (exact TradingView match). */
export function calcRSI(closes: readonly number[], period = 14): NullableSeries {
  const out: NullableSeries = new Array(closes.length).fill(null);
  if (period <= 0 || closes.length <= period) return out;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = closes[i]! - closes[i - 1]!;
    if (diff >= 0) gainSum += diff;
    else lossSum += -diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < closes.length; i++) {
    const diff = closes[i]! - closes[i - 1]!;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function calcMACD(closes: readonly number[], fast = 12, slow = 26, signal = 9) {
  const f = calcEMA(closes, fast);
  const s = calcEMA(closes, slow);
  const macdLine: NullableSeries = closes.map((_, i) =>
    f[i] !== null && f[i] !== undefined && s[i] !== null && s[i] !== undefined ? f[i]! - s[i]! : null,
  );
  const signalLine = calcEMA(macdLine, signal);
  const histogram: NullableSeries = macdLine.map((m, i) =>
    m !== null && signalLine[i] !== null && signalLine[i] !== undefined ? m - signalLine[i]! : null,
  );
  return { macdLine, signalLine, histogram };
}

export function calcBollingerBands(closes: readonly number[], period = 20, mult = 2) {
  const middle = calcSMA(closes, period);
  const upper: NullableSeries = new Array(closes.length).fill(null);
  const lower: NullableSeries = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const mean = middle[i];
    if (mean === null || mean === undefined) continue;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = closes[j]! - mean;
      sq += d * d;
    }
    const sd = Math.sqrt(sq / period);
    upper[i] = mean + mult * sd;
    lower[i] = mean - mult * sd;
  }
  return { upper, middle, lower };
}

export function calcATR(candles: readonly CandleRecord[], period = 14): NullableSeries {
  const out: NullableSeries = new Array(candles.length).fill(null);
  if (period <= 0 || candles.length === 0) return out;
  const tr: number[] = candles.map((c, i) => {
    if (i === 0) return c.high - c.low;
    const prevClose = candles[i - 1]!.close;
    return Math.max(c.high - c.low, Math.abs(c.high - prevClose), Math.abs(c.low - prevClose));
  });
  if (candles.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr[i]!;
  let prevAtr = sum / period;
  out[period - 1] = prevAtr;
  for (let i = period; i < candles.length; i++) {
    prevAtr = (prevAtr * (period - 1) + tr[i]!) / period;
    out[i] = prevAtr;
  }
  return out;
}

/** Session-aware VWAP; returns null when volume is missing (never invents zero volume). */
export function calcVWAP(candles: readonly CandleRecord[]): NullableSeries {
  const out: NullableSeries = new Array(candles.length).fill(null);
  let cumPV = 0;
  let cumV = 0;
  let curDay = -1;
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!;
    const day = Math.floor(c.open_time_utc / 86_400_000);
    if (day !== curDay) {
      cumPV = 0;
      cumV = 0;
      curDay = day;
    }
    if (c.volume === null || c.volume_status === 'missing') {
      out[i] = null;
      continue;
    }
    const typical = (c.high + c.low + c.close) / 3;
    cumPV += typical * c.volume;
    cumV += c.volume;
    out[i] = cumV > 0 ? cumPV / cumV : null;
  }
  return out;
}

export function calcStochastic(candles: readonly CandleRecord[], kPeriod = 14, dPeriod = 3) {
  const kRaw: NullableSeries = new Array(candles.length).fill(null);
  for (let i = kPeriod - 1; i < candles.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (candles[j]!.high > hi) hi = candles[j]!.high;
      if (candles[j]!.low < lo) lo = candles[j]!.low;
    }
    kRaw[i] = hi === lo ? 50 : ((candles[i]!.close - lo) / (hi - lo)) * 100;
  }
  return { k: kRaw, d: calcSMA(kRaw, dPeriod) };
}

export function calcDonchian(candles: readonly CandleRecord[], period = 20) {
  const upper: NullableSeries = new Array(candles.length).fill(null);
  const lower: NullableSeries = new Array(candles.length).fill(null);
  const middle: NullableSeries = new Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i++) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (candles[j]!.high > hi) hi = candles[j]!.high;
      if (candles[j]!.low < lo) lo = candles[j]!.low;
    }
    upper[i] = hi;
    lower[i] = lo;
    middle[i] = (hi + lo) / 2;
  }
  return { upper, middle, lower };
}

export function calcSupertrend(candles: readonly CandleRecord[], period = 10, mult = 3) {
  const atr = calcATR(candles, period);
  const line: NullableSeries = new Array(candles.length).fill(null);
  const dir: NullableSeries = new Array(candles.length).fill(null); // 1 bull, -1 bear
  let prevUpper = 0;
  let prevLower = 0;
  let prevDir = 1;
  for (let i = 0; i < candles.length; i++) {
    const a = atr[i];
    if (a === null || a === undefined) continue;
    const c = candles[i]!;
    const hl2 = (c.high + c.low) / 2;
    let upper = hl2 + mult * a;
    let lower = hl2 - mult * a;
    if (i > 0 && atr[i - 1] !== null) {
      const prevClose = candles[i - 1]!.close;
      upper = upper < prevUpper || prevClose > prevUpper ? upper : prevUpper;
      lower = lower > prevLower || prevClose < prevLower ? lower : prevLower;
      prevDir = c.close > prevUpper ? 1 : c.close < prevLower ? -1 : prevDir;
    }
    prevUpper = upper;
    prevLower = lower;
    dir[i] = prevDir;
    line[i] = prevDir === 1 ? lower : upper;
  }
  return { line, direction: dir };
}

export function calcADX(candles: readonly CandleRecord[], period = 14): NullableSeries {
  const out: NullableSeries = new Array(candles.length).fill(null);
  if (candles.length <= period * 2) return out;
  const plusDm: number[] = [0];
  const minusDm: number[] = [0];
  const tr: number[] = [candles[0]!.high - candles[0]!.low];
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i]!;
    const p = candles[i - 1]!;
    const up = c.high - p.high;
    const dn = p.low - c.low;
    plusDm.push(up > dn && up > 0 ? up : 0);
    minusDm.push(dn > up && dn > 0 ? dn : 0);
    tr.push(Math.max(c.high - c.low, Math.abs(c.high - p.close), Math.abs(c.low - p.close)));
  }
  let sTr = 0;
  let sP = 0;
  let sM = 0;
  const dx: (number | null)[] = new Array(candles.length).fill(null);
  for (let i = 1; i <= period; i++) {
    sTr += tr[i]!;
    sP += plusDm[i]!;
    sM += minusDm[i]!;
  }
  for (let i = period; i < candles.length; i++) {
    if (i > period) {
      sTr = sTr - sTr / period + tr[i]!;
      sP = sP - sP / period + plusDm[i]!;
      sM = sM - sM / period + minusDm[i]!;
    }
    const pDi = sTr > 0 ? (100 * sP) / sTr : 0;
    const mDi = sTr > 0 ? (100 * sM) / sTr : 0;
    const sum = pDi + mDi;
    dx[i] = sum > 0 ? (100 * Math.abs(pDi - mDi)) / sum : 0;
  }
  return calcSMA(dx, period);
}

export function calcIchimoku(candles: readonly CandleRecord[], conv = 9, base = 26, spanB = 52) {
  const mid = (i: number, len: number): number | null => {
    if (i < len - 1) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let j = i - len + 1; j <= i; j++) {
      if (candles[j]!.high > hi) hi = candles[j]!.high;
      if (candles[j]!.low < lo) lo = candles[j]!.low;
    }
    return (hi + lo) / 2;
  };
  const tenkan = candles.map((_, i) => mid(i, conv));
  const kijun = candles.map((_, i) => mid(i, base));
  const senkouB = candles.map((_, i) => mid(i, spanB));
  const senkouA = tenkan.map((t, i) => (t !== null && kijun[i] !== null ? (t + kijun[i]!) / 2 : null));
  return { tenkan, kijun, senkouA, senkouB };
}

export function calcStandardPivots(candles: readonly CandleRecord[]) {
  const p: NullableSeries = new Array(candles.length).fill(null);
  const r1: NullableSeries = new Array(candles.length).fill(null);
  const s1: NullableSeries = new Array(candles.length).fill(null);
  for (let i = 1; i < candles.length; i++) {
    const prev = candles[i - 1]!;
    const pivot = (prev.high + prev.low + prev.close) / 3;
    p[i] = pivot;
    r1[i] = 2 * pivot - prev.low;
    s1[i] = 2 * pivot - prev.high;
  }
  return { p, r1, s1 };
}

export function calcVolumeSeries(candles: readonly CandleRecord[]): NullableSeries {
  return candles.map((c) => (c.volume_status === 'missing' ? null : c.volume));
}

export const BUILTIN_INDICATOR_NAMES = [
  'SMA',
  'EMA',
  'WMA',
  'VWAP',
  'RSI',
  'MACD',
  'Bollinger Bands',
  'ATR',
  'Stochastic',
  'ADX',
  'Supertrend',
  'Ichimoku',
  'Standard Pivots',
  'Volume',
  'Donchian',
] as const;
