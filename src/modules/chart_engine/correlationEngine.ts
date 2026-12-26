import type { CandleRecord } from '../../contracts';

export interface AlignedComparisonPoint {
  baseIdx: number;
  basePct: number;
  compPct: number;
  compPrice: number;
}

/**
 * Aligns a secondary comparison symbol (e.g., DXY vs XAUUSD, ETHUSDT vs BTCUSDT)
 * strictly by matching UTC timestamps (never fabricates missing comparison bars).
 * Returns normalized % change from the first aligned bar.
 */
export function alignComparisonSeries(
  baseCandles: readonly CandleRecord[],
  compCandles: readonly CandleRecord[],
): AlignedComparisonPoint[] {
  if (baseCandles.length === 0 || compCandles.length === 0) return [];
  const compByTs = new Map<number, number>();
  for (const c of compCandles) {
    compByTs.set(c.open_time_utc, c.close);
  }
  const matched: Array<{ baseIdx: number; baseClose: number; compClose: number }> = [];
  for (let i = 0; i < baseCandles.length; i++) {
    const bc = baseCandles[i]!;
    const cc = compByTs.get(bc.open_time_utc);
    if (cc !== undefined && bc.close > 0 && cc > 0) {
      matched.push({ baseIdx: i, baseClose: bc.close, compClose: cc });
    }
  }
  if (matched.length < 2) return [];
  const b0 = matched[0]!.baseClose;
  const c0 = matched[0]!.compClose;
  return matched.map((m) => ({
    baseIdx: m.baseIdx,
    basePct: ((m.baseClose - b0) / b0) * 100,
    compPct: ((m.compClose - c0) / c0) * 100,
    compPrice: m.compClose,
  }));
}

/**
 * Computes rolling Pearson correlation (-1..+1) between base and comparison log-returns
 * strictly across aligned timestamps.
 */
export function computeRollingCorrelation(
  baseCandles: readonly CandleRecord[],
  compCandles: readonly CandleRecord[],
  window = 20,
): (number | null)[] {
  const out: (number | null)[] = new Array(baseCandles.length).fill(null);
  const aligned = alignComparisonSeries(baseCandles, compCandles);
  if (aligned.length < window + 1) return out;

  const baseRets: number[] = [];
  const compRets: number[] = [];
  const indices: number[] = [];
  for (let i = 1; i < aligned.length; i++) {
    const prev = aligned[i - 1]!;
    const cur = aligned[i]!;
    baseRets.push(cur.basePct - prev.basePct);
    compRets.push(cur.compPct - prev.compPct);
    indices.push(cur.baseIdx);
  }

  for (let i = window - 1; i < baseRets.length; i++) {
    let sx = 0;
    let sy = 0;
    for (let k = i - window + 1; k <= i; k++) {
      sx += baseRets[k]!;
      sy += compRets[k]!;
    }
    const mx = sx / window;
    const my = sy / window;
    let cov = 0;
    let vx = 0;
    let vy = 0;
    for (let k = i - window + 1; k <= i; k++) {
      const dx = baseRets[k]! - mx;
      const dy = compRets[k]! - my;
      cov += dx * dy;
      vx += dx * dx;
      vy += dy * dy;
    }
    const denom = Math.sqrt(vx * vy);
    out[indices[i]!] = denom > 1e-12 ? Math.max(-1, Math.min(1, cov / denom)) : 0;
  }
  return out;
}
