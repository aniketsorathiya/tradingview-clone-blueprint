import type { Timeframe } from '../../contracts';
import type { ChartSeriesStyle } from '../chart_engine/canvasRenderer';

export const FAVORITES_STORAGE_KEY = 'meridian_favorites_v1';

export interface FavoritesState {
  tools: string[];
  barVisible: boolean;
  barPos: { x: number; y: number };
  indicators: string[];
  timeframes: Timeframe[];
  chartStyles: ChartSeriesStyle[];
}

export const ALL_CHART_STYLES: readonly { id: ChartSeriesStyle; label: string; short: string }[] = [
  { id: 'candles', label: 'Candles', short: 'Cnd' },
  { id: 'hollow_candles', label: 'Hollow Candles', short: 'Hol' },
  { id: 'bars', label: 'Bars', short: 'Bar' },
  { id: 'line', label: 'Line', short: 'Lin' },
  { id: 'area', label: 'Area', short: 'Are' },
  { id: 'heikin_ashi', label: 'Heikin Ashi (Derived)', short: 'HA' },
  { id: 'renko', label: 'Renko (Derived)', short: 'Rnk' },
];

export function defaultFavoritesState(): FavoritesState {
  return {
    tools: [
      'trendline',
      'horizontal_line',
      'fib_retracement',
      'rectangle',
      'long_position',
      'anchored_vwap',
      'fixed_volume_profile',
      'text_callout',
    ],
    barVisible: true,
    barPos: { x: 360, y: 12 },
    indicators: ['EMA', 'RSI', 'Volume'],
    timeframes: ['1m', '5m', '15m', '1h', '4h', '1d'],
    chartStyles: ['candles'],
  };
}

export function toggleFavoriteItem<T extends string>(list: readonly T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export function reorderFavoriteItem<T extends string>(
  list: readonly T[],
  fromIdx: number,
  toIdx: number,
): T[] {
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length) {
    return [...list];
  }
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  if (moved !== undefined) next.splice(toIdx, 0, moved);
  return next;
}

export function clampBarPosition(
  pos: { x: number; y: number },
  containerW: number,
  containerH: number,
  barW = 240,
  barH = 38,
): { x: number; y: number } {
  const maxX = Math.max(8, containerW - Math.min(barW, containerW - 16));
  const maxY = Math.max(8, containerH - Math.min(barH, containerH - 16));
  return {
    x: Math.round(Math.max(4, Math.min(maxX, pos.x))),
    y: Math.round(Math.max(4, Math.min(maxY, pos.y))),
  };
}

export function loadFavoritesState(): FavoritesState {
  const def = defaultFavoritesState();
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<FavoritesState>;
    return {
      tools: Array.isArray(parsed.tools) ? parsed.tools.filter((x): x is string => typeof x === 'string') : def.tools,
      barVisible: typeof parsed.barVisible === 'boolean' ? parsed.barVisible : def.barVisible,
      barPos:
        parsed.barPos && typeof parsed.barPos.x === 'number' && typeof parsed.barPos.y === 'number'
          ? { x: Math.max(4, parsed.barPos.x), y: Math.max(4, parsed.barPos.y) }
          : def.barPos,
      indicators: Array.isArray(parsed.indicators) ? parsed.indicators.filter((x): x is string => typeof x === 'string') : def.indicators,
      timeframes: Array.isArray(parsed.timeframes) ? (parsed.timeframes as Timeframe[]) : def.timeframes,
      chartStyles: Array.isArray(parsed.chartStyles) ? (parsed.chartStyles as ChartSeriesStyle[]) : def.chartStyles,
    };
  } catch {
    return def;
  }
}

export function saveFavoritesState(state: FavoritesState): void {
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* ignore storage quota errors */
  }
}
