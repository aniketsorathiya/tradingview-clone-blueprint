import type { CandleRecord } from '../../contracts';

export type PriceScaleMode = 'linear' | 'log' | 'percent';

/** DPR-aware sub-pixel snapping so candle wicks/bodies stay razor crisp at 100%–200% zoom. */
export function snapPixel(coord: number, dpr: number): number {
  return Math.round(coord * dpr) / dpr;
}

export function snapCrispLine(coord: number, dpr: number): number {
  const half = 0.5 / dpr;
  return Math.floor(coord * dpr) / dpr + half;
}

export interface ChartViewport {
  /** Logical bar index on the right edge (can be > candles.length - 1 for right margin). */
  rightOffsetBars: number;
  barSpacingPx: number;
  priceScaleMode: PriceScaleMode;
  manualPriceMin: number | null;
  manualPriceMax: number | null;
  inverted?: boolean;
}

export interface PlotRect {
  x: number;
  y: number;
  width: number;
  height: number;
  priceAxisWidth: number;
  timeAxisHeight: number;
}

export function computeVisibleRange(
  totalBars: number,
  plotWidth: number,
  vp: ChartViewport,
): { startIdx: number; endIdx: number; rightBarFloat: number } {
  const visibleBars = Math.max(1, plotWidth / vp.barSpacingPx);
  const rightBarFloat = totalBars - 1 + vp.rightOffsetBars;
  const leftBarFloat = rightBarFloat - visibleBars;
  return {
    startIdx: Math.max(0, Math.floor(leftBarFloat)),
    endIdx: Math.min(totalBars, Math.ceil(rightBarFloat) + 1),
    rightBarFloat,
  };
}

export function barIndexToX(idx: number, rightBarFloat: number, plot: PlotRect, vp: ChartViewport): number {
  return plot.x + plot.width - (rightBarFloat - idx) * vp.barSpacingPx - vp.barSpacingPx * 0.5;
}

export function xToBarIndex(x: number, rightBarFloat: number, plot: PlotRect, vp: ChartViewport): number {
  const distFromRight = plot.x + plot.width - x - vp.barSpacingPx * 0.5;
  return Math.round(rightBarFloat - distFromRight / vp.barSpacingPx);
}

/** Converts UTC timestamp to nearest bar index (or linearly extrapolated index off-edge). */
export function timeToBarIndex(candles: readonly CandleRecord[], utcTs: number): number {
  if (candles.length === 0) return 0;
  if (candles.length === 1) return 0;
  const first = candles[0]!;
  const last = candles[candles.length - 1]!;
  if (utcTs <= first.open_time_utc) {
    const step = candles[1]!.open_time_utc - first.open_time_utc || 60_000;
    return (utcTs - first.open_time_utc) / step;
  }
  if (utcTs >= last.open_time_utc) {
    const prev = candles[candles.length - 2]!;
    const step = last.open_time_utc - prev.open_time_utc || 60_000;
    return candles.length - 1 + (utcTs - last.open_time_utc) / step;
  }
  // Binary search.
  let lo = 0;
  let hi = candles.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid]!.open_time_utc <= utcTs) lo = mid;
    else hi = mid;
  }
  const c0 = candles[lo]!;
  const c1 = candles[hi]!;
  const span = c1.open_time_utc - c0.open_time_utc;
  return span > 0 ? lo + (utcTs - c0.open_time_utc) / span : lo;
}

export function barIndexToTime(candles: readonly CandleRecord[], idx: number): number {
  if (candles.length === 0) return 0;
  const clamped = Math.max(0, Math.min(candles.length - 1, Math.round(idx)));
  return candles[clamped]!.open_time_utc;
}

export interface PriceBounds {
  min: number;
  max: number;
  base: number; // reference price for percent mode
}

export function computePriceBounds(
  candles: readonly CandleRecord[],
  startIdx: number,
  endIdx: number,
  vp: ChartViewport,
): PriceBounds {
  if (vp.manualPriceMin !== null && vp.manualPriceMax !== null && vp.manualPriceMax > vp.manualPriceMin) {
    const base = candles[startIdx]?.open ?? 1;
    return { min: vp.manualPriceMin, max: vp.manualPriceMax, base: base === 0 ? 1 : base };
  }
  if (candles.length === 0 || startIdx >= endIdx) {
    return { min: 0, max: 100, base: 1 };
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = startIdx; i < endIdx; i++) {
    const c = candles[i]!;
    if (c.low < lo) lo = c.low;
    if (c.high > hi) hi = c.high;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { min: 0, max: 100, base: 1 };
  const pad = Math.max(1, (hi - lo) * 0.08);
  const base = candles[startIdx]?.open ?? 1;
  return { min: lo - pad, max: hi + pad, base: base === 0 ? 1 : base };
}

export function priceToY(
  price: number,
  bounds: PriceBounds,
  plot: PlotRect,
  mode: PriceScaleMode,
  inverted = false,
): number {
  const rawT =
    mode === 'log' && price > 0 && bounds.min > 0 && bounds.max > 0
      ? (Math.log(price) - Math.log(bounds.min)) / Math.max(1e-9, Math.log(bounds.max) - Math.log(bounds.min))
      : (price - bounds.min) / Math.max(1e-9, bounds.max - bounds.min);
  const t = inverted ? 1 - rawT : rawT;
  return plot.y + plot.height - t * plot.height;
}

export function yToPrice(
  y: number,
  bounds: PriceBounds,
  plot: PlotRect,
  mode: PriceScaleMode,
  inverted = false,
): number {
  const rawT = (plot.y + plot.height - y) / Math.max(1, plot.height);
  const t = inverted ? 1 - rawT : rawT;
  if (mode === 'log' && bounds.min > 0 && bounds.max > 0) {
    return Math.exp(Math.log(bounds.min) + t * (Math.log(bounds.max) - Math.log(bounds.min)));
  }
  return bounds.min + t * (bounds.max - bounds.min);
}

export type AxisHitZone = 'price_axis' | 'time_axis' | 'plot';

/** Classifies a pointer coordinate relative to the chart plot, right price axis, or bottom time axis. */
export function getAxisHitZone(x: number, y: number, plot: PlotRect, edgeMargin = 0): AxisHitZone {
  if (x >= plot.x + plot.width - edgeMargin && y >= plot.y && y < plot.y + plot.height) {
    return 'price_axis';
  }
  if (y >= plot.y + plot.height - edgeMargin && x >= plot.x && x < plot.x + plot.width) {
    return 'time_axis';
  }
  return 'plot';
}

/**
 * Exponential vertical price-axis zoom (TradingView mobile & desktop parity):
 * - Dragging UP (deltaY < 0) expands/zooms IN vertically (smaller price span, taller candles).
 * - Dragging DOWN (deltaY > 0) compresses/zooms OUT vertically (wider price span, shorter candles).
 */
export function zoomPriceBounds(
  startMin: number,
  startMax: number,
  deltaY: number,
  mode: PriceScaleMode,
): { min: number; max: number } {
  const safeSpan = Math.max(1, startMax - startMin);
  const factor = Math.max(0.05, Math.min(20, Math.exp(deltaY * 0.006)));

  if (mode === 'log' && startMin > 0 && startMax > 0) {
    const lo = Math.log(startMin);
    const hi = Math.log(startMax);
    const mid = (lo + hi) * 0.5;
    const half = Math.max(1e-6, (hi - lo) * 0.5 * factor);
    return {
      min: Math.max(1e-6, Math.exp(mid - half)),
      max: Math.exp(mid + half),
    };
  }

  const mid = (startMin + startMax) * 0.5;
  const half = Math.max(1, safeSpan * 0.5 * factor);
  return {
    min: mid - half,
    max: mid + half,
  };
}

/** Pans the manual price window vertically as the user drags up/down on the plot area. */
export function panPriceBounds(
  startMin: number,
  startMax: number,
  deltaY: number,
  plotHeight: number,
  mode: PriceScaleMode,
  inverted = false,
): { min: number; max: number } {
  const h = Math.max(1, plotHeight);
  const dir = inverted ? -1 : 1;
  const ratio = (deltaY / h) * dir;

  if (mode === 'log' && startMin > 0 && startMax > 0) {
    const lo = Math.log(startMin);
    const hi = Math.log(startMax);
    const shift = (hi - lo) * ratio;
    return {
      min: Math.max(1e-6, Math.exp(lo + shift)),
      max: Math.exp(hi + shift),
    };
  }

  const shift = (startMax - startMin) * ratio;
  return {
    min: startMin + shift,
    max: startMax + shift,
  };
}

/**
 * Exponential horizontal time-axis zoom (TradingView mobile & desktop parity):
 * - Dragging RIGHT (deltaX > 0) expands/zooms IN horizontally (wider candles).
 * - Dragging LEFT (deltaX < 0) compresses/zooms OUT horizontally (more bars visible).
 */
export function zoomBarSpacing(startBarSpacingPx: number, deltaX: number): number {
  const factor = Math.exp(deltaX * 0.007);
  return Math.max(0.5, Math.min(64, startBarSpacingPx * factor));
}

