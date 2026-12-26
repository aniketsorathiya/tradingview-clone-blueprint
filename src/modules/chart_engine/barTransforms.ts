import type { CandleRecord } from '../../contracts';

/**
 * Pure derived bar transformers (Heikin-Ashi & Renko).
 * Derived bars NEVER overwrite raw CandleRecord data in DATA_LAYER or execution prices in REPLAY_ENGINE!
 */
export function buildHeikinAshi(candles: readonly CandleRecord[]): CandleRecord[] {
  const out: CandleRecord[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!;
    const prev = out[i - 1];
    const haClose = Math.round((c.open + c.high + c.low + c.close) / 4);
    const haOpen = prev ? Math.round((prev.open + prev.close) / 2) : Math.round((c.open + c.close) / 2);
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    out.push({
      ...c,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
    });
  }
  return out;
}

export function buildRenko(candles: readonly CandleRecord[], customBrickScaled: number): { bars: CandleRecord[]; brickScaled: number } {
  if (candles.length === 0) return { bars: [], brickScaled: 0 };
  let brick = Math.round(customBrickScaled);
  if (brick <= 0) {
    // Auto brick size from average bar range (ATR-like proxy)
    let sum = 0;
    const n = Math.min(candles.length, 60);
    for (let i = candles.length - n; i < candles.length; i++) {
      sum += candles[i]!.high - candles[i]!.low;
    }
    brick = Math.max(1, Math.round((sum / n) * 1.25));
  }
  const bars: CandleRecord[] = [];
  let anchor = candles[0]!.close;
  for (const c of candles) {
    let diff = c.close - anchor;
    let guard = 0;
    while (Math.abs(diff) >= brick && guard < 200) {
      const dir = diff > 0 ? 1 : -1;
      const open = anchor;
      const close = anchor + dir * brick;
      bars.push({
        ...c,
        open,
        close,
        high: Math.max(open, close),
        low: Math.min(open, close),
      });
      anchor = close;
      diff = c.close - anchor;
      guard++;
    }
  }
  return { bars, brickScaled: brick };
}
