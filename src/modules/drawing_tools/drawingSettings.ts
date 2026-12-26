import type { DrawingKind, DrawingObject, Timeframe } from '../../contracts';

export type ThemeMode = 'dark' | 'light';
export type LineStyleKind = 'solid' | 'dashed' | 'dotted';
export type TextAlignH = 'left' | 'center' | 'right';
export type TextAlignV = 'top' | 'middle' | 'bottom';
export type PointerStyle = 'none' | 'arrow' | 'dot';
export type PitchforkVariant = 'standard' | 'schiff' | 'modified_schiff' | 'inside';

export interface FibLevelSetting {
  ratio: number;
  enabled: boolean;
  color: string;
}

export interface VisibilityConfig {
  ticks: boolean;
  seconds: boolean;
  minutes: boolean;
  hours: boolean;
  days: boolean;
  weeks: boolean;
  months: boolean;
}

export interface TextStyleConfig {
  text: string;
  fontSize: number;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  color: string;
  alignH: TextAlignH;
  alignV: TextAlignV;
  boxFill: boolean;
  boxFillColor: string;
  boxBorder: boolean;
  boxBorderColor: string;
  pointerStyle: PointerStyle;
}

export interface PositionConfig {
  accountSize: number;
  riskMode: 'amount' | 'percent';
  riskValue: number;
  leverage: number;
  qtyPrecision: number;
  showPnl: boolean;
  showRR: boolean;
  showQty: boolean;
}

export interface MeasureConfig {
  showBars: boolean;
  showPriceDelta: boolean;
  showPercent: boolean;
}

export interface DrawingStyleConfig {
  color: string;
  width: number;
  lineStyle: LineStyleKind;
  fillEnabled: boolean;
  fillColor: string;
  fillOpacity: number; // 0..100
  extendLeft: boolean;
  extendRight: boolean;
  showPriceLabel: boolean;
  showMidline: boolean;
  // Fib Retracement & Extension
  fibShowTrendline: boolean;
  fibTrendlineStyle: LineStyleKind;
  fibLevelWidth: number;
  fibLevelStyle: LineStyleKind;
  fibReverse: boolean;
  fibShowPrices: boolean;
  fibShowLevels: boolean;
  fibShowBackground: boolean;
  fibLogScale: boolean;
  fibFontSize: number;
  fibLevels: FibLevelSetting[];
  // Pitchfork
  pitchforkVariant: PitchforkVariant;
  pitchforkShowStdLevels: boolean;
  // Brush
  brushSmooth: boolean;
  // Position, Measure, Text, Visibility
  text: TextStyleConfig;
  position: PositionConfig;
  measure: MeasureConfig;
  visibility: VisibilityConfig;
}

export interface DrawingTemplate {
  id: string;
  name: string;
  kind: DrawingKind;
  style: DrawingStyleConfig;
  isDefault: boolean;
}

export interface DrawingTemplateStore {
  templates: DrawingTemplate[];
  defaultsByKind: Partial<Record<DrawingKind, DrawingStyleConfig>>;
}

export const ALL_VISIBILITY_ON: VisibilityConfig = {
  ticks: true,
  seconds: true,
  minutes: true,
  hours: true,
  days: true,
  weeks: true,
  months: true,
};

export const DEFAULT_FIB_RETRACEMENT_LEVELS: readonly FibLevelSetting[] = [
  { ratio: 0, enabled: true, color: '#787b86' },
  { ratio: 0.236, enabled: true, color: '#ef5350' },
  { ratio: 0.382, enabled: true, color: '#f59e0b' },
  { ratio: 0.5, enabled: true, color: '#26a69a' },
  { ratio: 0.618, enabled: true, color: '#2962ff' },
  { ratio: 0.786, enabled: true, color: '#a855f7' },
  { ratio: 1, enabled: true, color: '#787b86' },
];

export const DEFAULT_FIB_EXTENSION_LEVELS: readonly FibLevelSetting[] = [
  { ratio: 0, enabled: true, color: '#787b86' },
  { ratio: 0.382, enabled: false, color: '#f59e0b' },
  { ratio: 0.618, enabled: true, color: '#2962ff' },
  { ratio: 1, enabled: true, color: '#26a69a' },
  { ratio: 1.272, enabled: true, color: '#06b6d4' },
  { ratio: 1.618, enabled: true, color: '#ef5350' },
  { ratio: 2.618, enabled: true, color: '#a855f7' },
];

export const DRAWING_COLOR_SWATCHES: readonly string[] = [
  '#2962ff',
  '#26a69a',
  '#ef5350',
  '#f59e0b',
  '#a855f7',
  '#06b6d4',
  '#ec4899',
  '#d1d4dc',
  '#1e293b',
];

export function defaultStyleForKind(kind: DrawingKind, theme: ThemeMode = 'dark'): DrawingStyleConfig {
  const isLight = theme === 'light';
  const baseColor =
    kind === 'long_position'
      ? '#26a69a'
      : kind === 'short_position'
        ? '#ef5350'
        : kind === 'fib_retracement' || kind === 'fib_extension'
          ? '#2962ff'
          : '#2962ff';

  const defaultTextColor = isLight ? '#0f172a' : '#e2e8f0';
  const defaultBoxFill = isLight ? '#f8fafc' : '#1e222d';

  return {
    color: baseColor,
    width: kind === 'brush' ? 2.5 : 1.5,
    lineStyle: 'solid',
    fillEnabled: kind === 'rectangle' || kind === 'ellipse' || kind === 'parallel_channel' || kind === 'pitchfork',
    fillColor: baseColor,
    fillOpacity: kind === 'parallel_channel' || kind === 'pitchfork' ? 12 : 15,
    extendLeft: kind === 'extended_line' || kind === 'horizontal_line',
    extendRight: kind === 'ray' || kind === 'extended_line' || kind === 'horizontal_line' || kind === 'horizontal_ray',
    showPriceLabel: true,
    showMidline: kind === 'parallel_channel',
    fibShowTrendline: true,
    fibTrendlineStyle: 'dashed',
    fibLevelWidth: 1.2,
    fibLevelStyle: 'solid',
    fibReverse: false,
    fibShowPrices: true,
    fibShowLevels: true,
    fibShowBackground: true,
    fibLogScale: false,
    fibFontSize: 10,
    fibLevels: (kind === 'fib_extension' ? DEFAULT_FIB_EXTENSION_LEVELS : DEFAULT_FIB_RETRACEMENT_LEVELS).map((l) => ({
      ...l,
    })),
    pitchforkVariant: 'standard',
    pitchforkShowStdLevels: false,
    brushSmooth: true,
    text: {
      text: kind === 'text_callout' ? 'Note' : '',
      fontSize: kind === 'text_callout' ? 12 : 11,
      fontFamily: 'system-ui, sans-serif',
      bold: kind === 'text_callout',
      italic: false,
      color: defaultTextColor,
      alignH: kind === 'horizontal_line' || kind === 'horizontal_ray' ? 'right' : 'center',
      alignV: 'top',
      boxFill: kind === 'text_callout',
      boxFillColor: defaultBoxFill,
      boxBorder: kind === 'text_callout',
      boxBorderColor: baseColor,
      pointerStyle: kind === 'text_callout' ? 'dot' : 'none',
    },
    position: {
      accountSize: 10_000,
      riskMode: 'percent',
      riskValue: 1,
      leverage: 10,
      qtyPrecision: 2,
      showPnl: true,
      showRR: true,
      showQty: true,
    },
    measure: {
      showBars: true,
      showPriceDelta: true,
      showPercent: true,
    },
    visibility: { ...ALL_VISIBILITY_ON },
  };
}

/** Parses DrawingObject.style_json cleanly, remaining 100% backwards compatible with legacy { color, width }. */
export function parseDrawingStyle(drawing: DrawingObject, theme: ThemeMode = 'dark'): DrawingStyleConfig {
  const base = defaultStyleForKind(drawing.kind, theme);
  try {
    const raw = JSON.parse(drawing.style_json) as Partial<DrawingStyleConfig>;
    const merged: DrawingStyleConfig = {
      ...base,
      ...raw,
      text: {
        ...base.text,
        ...(raw.text ?? {}),
        text: raw.text?.text ?? drawing.label ?? base.text.text,
      },
      position: { ...base.position, ...(raw.position ?? {}) },
      measure: { ...base.measure, ...(raw.measure ?? {}) },
      visibility: { ...base.visibility, ...(raw.visibility ?? {}) },
      fibLevels:
        Array.isArray(raw.fibLevels) && raw.fibLevels.length > 0
          ? raw.fibLevels.map((l) => ({
              ratio: Number(l.ratio),
              enabled: Boolean(l.enabled),
              color: typeof l.color === 'string' ? l.color : base.color,
            }))
          : base.fibLevels,
    };
    return merged;
  } catch {
    return {
      ...base,
      text: { ...base.text, text: drawing.label ?? base.text.text },
    };
  }
}

export function serializeDrawingStyle(cfg: DrawingStyleConfig): string {
  return JSON.stringify(cfg);
}

export function isDrawingVisibleForTimeframe(style: DrawingStyleConfig, tf: Timeframe | undefined): boolean {
  if (!tf) return true;
  if (tf === '1m' || tf === '5m' || tf === '15m') return style.visibility.minutes;
  if (tf === '1h' || tf === '4h') return style.visibility.hours;
  if (tf === '1d') return style.visibility.days;
  return true;
}

export function lineDashForStyle(lineStyle: LineStyleKind, width: number): number[] {
  if (lineStyle === 'dashed') return [Math.max(5, width * 3.5), Math.max(4, width * 2.5)];
  if (lineStyle === 'dotted') return [Math.max(1.5, width), Math.max(3, width * 2)];
  return [];
}

export function hexToRgba(hex: string, opacityPct: number): string {
  const alpha = Math.max(0, Math.min(1, opacityPct / 100));
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0]! + clean[0]!, 16);
    const g = parseInt(clean[1]! + clean[1]!, 16);
    const b = parseInt(clean[2]! + clean[2]!, 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r},${g},${b},${alpha.toFixed(2)})`;
    }
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r},${g},${b},${alpha.toFixed(2)})`;
    }
  }
  return `rgba(41,98,255,${alpha.toFixed(2)})`;
}

export function supportsDrawingAlert(kind: DrawingKind): boolean {
  return (
    kind === 'horizontal_line' ||
    kind === 'horizontal_ray' ||
    kind === 'crossline' ||
    kind === 'trendline' ||
    kind === 'ray' ||
    kind === 'extended_line' ||
    kind === 'parallel_channel' ||
    kind === 'fib_retracement' ||
    kind === 'fib_extension'
  );
}

export interface PositionMetrics {
  entry: number;
  target: number;
  stop: number;
  riskAmount: number;
  rewardAmount: number;
  rr: number | null;
  qty: number;
  notional: number;
  marginRequired: number;
}

export function computePositionMetrics(
  entryScaled: number,
  targetScaled: number,
  stopScaled: number,
  priceScale: number,
  cfg: PositionConfig,
): PositionMetrics {
  const div = 10 ** priceScale;
  const entry = entryScaled / div;
  const target = targetScaled / div;
  const stop = stopScaled / div;
  const riskDist = Math.abs(entry - stop);
  const rewardDist = Math.abs(target - entry);
  const rr = riskDist > 0 ? Math.round((rewardDist / riskDist) * 100) / 100 : null;
  const riskAmount =
    cfg.riskMode === 'percent' ? (cfg.accountSize * Math.max(0, cfg.riskValue)) / 100 : Math.max(0, cfg.riskValue);
  const rawQty = riskDist > 0 ? riskAmount / riskDist : 0;
  const mult = 10 ** Math.max(0, Math.min(8, cfg.qtyPrecision));
  const qty = Math.floor(rawQty * mult) / mult;
  const rewardAmount = rewardDist * qty;
  const notional = entry * qty;
  const marginRequired = cfg.leverage > 0 ? notional / cfg.leverage : notional;
  return { entry, target, stop, riskAmount, rewardAmount, rr, qty, notional, marginRequired };
}

export function createEmptyTemplateStore(): DrawingTemplateStore {
  return { templates: [], defaultsByKind: {} };
}

export function kindDisplayName(kind: DrawingKind): string {
  const map: Record<DrawingKind, string> = {
    trendline: 'Trend Line',
    ray: 'Ray',
    info_line: 'Info Line',
    extended_line: 'Extended Line',
    horizontal_line: 'Horizontal Line',
    horizontal_ray: 'Horizontal Ray',
    vertical_line: 'Vertical Line',
    crossline: 'Crossline',
    parallel_channel: 'Parallel Channel',
    regression_trend: 'Regression Trend',
    flat_top_bottom: 'Flat Top/Bottom',
    disjoint_channel: 'Disjoint Channel',
    fib_retracement: 'Fib Retracement',
    fib_extension: 'Trend-Based Fib Extension',
    fib_channel: 'Fib Channel',
    fib_time_zone: 'Fib Time Zone',
    speed_fan: 'Speed Resistance Fan',
    speed_arcs: 'Speed Resistance Arcs',
    gann_box: 'Gann Box',
    gann_square: 'Gann Square',
    gann_fan: 'Gann Fan',
    pitchfork: 'Pitchfork',
    schiff_pitchfork: 'Schiff Pitchfork',
    modified_schiff_pitchfork: 'Modified Schiff Pitchfork',
    inside_pitchfork: 'Inside Pitchfork',
    xabcd_pattern: 'XABCD Pattern',
    cypher_pattern: 'Cypher Pattern',
    head_and_shoulders: 'Head & Shoulders',
    abcd_pattern: 'ABCD Pattern',
    triangle_pattern: 'Triangle Pattern',
    three_drives: 'Three Drives',
    elliott_impulse: 'Elliott Impulse (12345)',
    elliott_correction: 'Elliott Correction (ABC)',
    cyclic_lines: 'Cyclic Lines',
    time_cycles: 'Time Cycles',
    sine_line: 'Sine Line',
    long_position: 'Long Position',
    short_position: 'Short Position',
    position_forecast: 'Position Forecast',
    bars_pattern: 'Bars Pattern (Ghost)',
    ghost_feed: 'Ghost Feed',
    sector_tool: 'Sector',
    price_date_measure: 'Price & Date Range',
    price_range: 'Price Range',
    date_range: 'Date Range',
    anchored_vwap: 'Anchored VWAP',
    fixed_volume_profile: 'Fixed-Range Volume Profile',
    anchored_volume_profile: 'Anchored Volume Profile',
    brush: 'Brush',
    highlighter: 'Highlighter',
    arrow_line: 'Arrow',
    arrow_marker: 'Arrow Marker',
    rectangle: 'Rectangle',
    rotated_rectangle: 'Rotated Rectangle',
    path_tool: 'Path',
    circle: 'Circle',
    ellipse: 'Ellipse',
    polyline: 'Polyline',
    curve: 'Curve',
    double_curve: 'Double Curve',
    arc: 'Arc',
    text_callout: 'Text',
    anchored_text: 'Anchored Text',
    note: 'Note',
    price_note: 'Price Note',
    pin_marker: 'Pin',
    table_callout: 'Table',
    callout_box: 'Callout',
    flag_marker: 'Flag',
    signpost: 'Signpost',
    image_icon_embed: 'Image / Icon Embed',
  };
  return map[kind];
}
