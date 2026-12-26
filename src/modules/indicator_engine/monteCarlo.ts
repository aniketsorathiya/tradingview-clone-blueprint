import type { CandleRecord } from '../../contracts';

export interface MonteCarloSummary {
  runs: number;
  tradeCount: number;
  p5FinalEquity: number;
  p50FinalEquity: number;
  p95FinalEquity: number;
  medianMaxDrawdownPct: number;
  worstMaxDrawdownPct: number;
  riskOfRuinPct: number; // % of runs dipping below 50% of starting balance
}

/** Deterministic Mulberry32 PRNG so Monte Carlo results are 100% reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p)));
  return sorted[idx]!;
}

/**
 * Runs deterministic Monte Carlo trade-order reshuffling to estimate realistic drawdown
 * distribution and risk of ruin from a real array of trade P&L values.
 */
export function runMonteCarlo(
  tradePnls: readonly number[],
  startingBalance = 10_000,
  runs = 500,
  seed = 42,
): MonteCarloSummary {
  const safeRuns = Math.max(50, Math.min(2000, Math.floor(runs)));
  if (tradePnls.length === 0) {
    return {
      runs: 0,
      tradeCount: 0,
      p5FinalEquity: startingBalance,
      p50FinalEquity: startingBalance,
      p95FinalEquity: startingBalance,
      medianMaxDrawdownPct: 0,
      worstMaxDrawdownPct: 0,
      riskOfRuinPct: 0,
    };
  }
  const rng = mulberry32(seed);
  const finals: number[] = [];
  const maxDds: number[] = [];
  let ruinCount = 0;

  for (let r = 0; r < safeRuns; r++) {
    const arr = [...tradePnls];
    // Fisher-Yates shuffle
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i]!;
      arr[i] = arr[j]!;
      arr[j] = tmp;
    }
    let eq = startingBalance;
    let peak = startingBalance;
    let worstDdPct = 0;
    let ruined = false;
    for (const pnl of arr) {
      eq += pnl;
      if (eq > peak) peak = eq;
      if (peak > 0) {
        const dd = ((peak - eq) / peak) * 100;
        if (dd > worstDdPct) worstDdPct = dd;
      }
      if (eq <= startingBalance * 0.5) ruined = true;
    }
    if (ruined) ruinCount++;
    finals.push(Math.round(eq * 100) / 100);
    maxDds.push(Math.round(worstDdPct * 100) / 100);
  }
  finals.sort((a, b) => a - b);
  maxDds.sort((a, b) => a - b);
  return {
    runs: safeRuns,
    tradeCount: tradePnls.length,
    p5FinalEquity: percentile(finals, 0.05),
    p50FinalEquity: percentile(finals, 0.5),
    p95FinalEquity: percentile(finals, 0.95),
    medianMaxDrawdownPct: percentile(maxDds, 0.5),
    worstMaxDrawdownPct: maxDds[maxDds.length - 1] ?? 0,
    riskOfRuinPct: Math.round((ruinCount / safeRuns) * 1000) / 10,
  };
}

export type SessionFilterId = 'all' | 'asian' | 'london' | 'ny' | 'weekdays';

export function filterCandlesBySession(
  candles: readonly CandleRecord[],
  filter: SessionFilterId,
): CandleRecord[] {
  if (filter === 'all') return [...candles];
  return candles.filter((c) => {
    const d = new Date(c.open_time_utc);
    const day = d.getUTCDay();
    const h = d.getUTCHours();
    if (filter === 'weekdays') return day >= 1 && day <= 5;
    if (filter === 'asian') return h >= 0 && h < 8;
    if (filter === 'london') return h >= 7 && h < 16;
    return h >= 12 && h < 21; // NY UTC approx
  });
}
