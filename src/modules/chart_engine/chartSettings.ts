import type { Timeframe } from '../../contracts';
import type { LineStyleKind, ThemeMode, VisibilityConfig } from '../drawing_tools/drawingSettings';
import { ALL_VISIBILITY_ON } from '../drawing_tools/drawingSettings';

export type GridMode = 'both' | 'vert' | 'horz' | 'none';
export type BackgroundMode = 'solid' | 'gradient';
export type PriceSource = 'close' | 'open' | 'high' | 'low';

export interface ChartSettings {
  // 2.1 Symbol Tab
  symbol: {
    bodyUp: string;
    bodyDown: string;
    borderUp: string;
    borderDown: string;
    wickUp: string;
    wickDown: string;
    candleOpacity: number; // 10..100
    lineColor: string;
    areaFillOpacity: number; // 0..100
  };
  // 2.2 Status Line Tab
  statusLine: {
    showSymbolBadge: boolean;
    showOhlc: boolean;
    showBarChange: boolean;
    showVolume: boolean;
    showPartialPill: boolean;
  };
  // 2.3 Scales and Lines Tab
  scales: {
    showLastPriceLine: boolean;
    showLastPriceLabel: boolean;
    showHighLowLines: boolean;
    showPrevCloseLine: boolean;
    showCountdown: boolean;
    showWatermark: boolean;
    watermarkOpacity: number; // 5..40
    topMarginPct: number; // 0..35
    bottomMarginPct: number; // 0..35
  };
  // 2.4 Canvas Tab
  canvas: {
    bgMode: BackgroundMode;
    bgColor1: string;
    bgColor2: string;
    gridMode: GridMode;
    gridColor: string;
    crosshairColor: string;
    crosshairStyle: LineStyleKind;
    axisBorderColor: string;
  };
  // 2.5 Trading Tab
  trading: {
    showReplayTradeControls: boolean;
    showPositionMarkers: boolean;
    showExecutionLabels: boolean;
  };
  // 2.6 Alerts and Events Tab
  alertsEvents: {
    showAlertLines: boolean;
    showGapBands: boolean;
    showRepaintBadge: boolean;
    soundAlertsEnabled: boolean;
    desktopNotificationsEnabled: boolean;
  };
  // 2.7 Overlays & Features Tab (every optional overlay/tool can be toggled ON/OFF here)
  overlays: {
    showSessions: boolean;
    showKillzones: boolean;
    showPdhPdl: boolean;
    showPwhPwl: boolean;
    showOrb: boolean;
    orbMinutes: number; // 15 | 30 | 60
    showVolumeProfile: boolean;
    showSmcSwings: boolean;
    showSmcBosChoch: boolean;
    showSmcFvg: boolean;
    showSmcOrderBlocks: boolean;
    showCvdPane: boolean;
    showFootprintClusters: boolean;
    showDerivativesPane: boolean;
    showLiquidations: boolean;
    showNewsMarkers: boolean;
    pauseReplayBeforeNews: boolean;
    pauseMinutesBeforeNews: number;
    showReplayTradeMarkers: boolean;
    autoSnapshotOnExit: boolean;
    accountBalance: number;
    riskPercent: number;
    defaultLeverage: number;
    renkoBrickSize: number; // 0 = auto from ATR
    liveStreamingEnabled: boolean;
    showMtfMatrix: boolean;
    showComparisonOverlay: boolean;
    showCorrelationPane: boolean;
    showPropSimulator: boolean;
    showMobileQuickBar: boolean;
    webhookAlertsEnabled: boolean;
    magnetStrength: 'weak' | 'strong';
    blindReplayMode: boolean;
  };
}

export interface ChartSettingsTemplate {
  id: string;
  name: string;
  settings: ChartSettings;
}

export interface ChartSettingsTemplateStore {
  templates: ChartSettingsTemplate[];
}

export interface IndicatorConfig {
  length: number;
  length2: number;
  multiplier: number;
  source: PriceSource;
  color: string;
  width: number;
  visible: boolean;
  visibility: VisibilityConfig;
}

export interface IndicatorTemplateBundle {
  id: string;
  name: string;
  enabledIndicators: string[];
  configs: Record<string, IndicatorConfig>;
}

export interface IndicatorTemplateStore {
  templates: IndicatorTemplateBundle[];
}

export function defaultChartSettings(theme: ThemeMode = 'light'): ChartSettings {
  const isLight = theme === 'light';
  return {
    symbol: {
      bodyUp: '#089981',
      bodyDown: '#f23645',
      borderUp: '#089981',
      borderDown: '#f23645',
      wickUp: '#089981',
      wickDown: '#f23645',
      candleOpacity: 100,
      lineColor: '#2962ff',
      areaFillOpacity: 24,
    },
    statusLine: {
      showSymbolBadge: true,
      showOhlc: true,
      showBarChange: true,
      showVolume: true,
      showPartialPill: true,
    },
    scales: {
      showLastPriceLine: true,
      showLastPriceLabel: true,
      showHighLowLines: false,
      showPrevCloseLine: false,
      showCountdown: true,
      showWatermark: false,
      watermarkOpacity: 8,
      topMarginPct: 8,
      bottomMarginPct: 12,
    },
    canvas: {
      bgMode: 'solid',
      bgColor1: isLight ? '#ffffff' : '#131722',
      bgColor2: isLight ? '#f8f9fd' : '#0b0e17',
      gridMode: 'both',
      gridColor: isLight ? '#edf0f7' : '#2a2e39',
      crosshairColor: isLight ? '#9598a1' : '#787b86',
      crosshairStyle: 'dashed',
      axisBorderColor: isLight ? '#e0e3eb' : '#2a2e39',
    },
    trading: {
      showReplayTradeControls: true,
      showPositionMarkers: true,
      showExecutionLabels: true,
    },
    alertsEvents: {
      showAlertLines: true,
      showGapBands: true,
      showRepaintBadge: true,
      soundAlertsEnabled: false,
      desktopNotificationsEnabled: false,
    },
    overlays: {
      showSessions: false,
      showKillzones: false,
      showPdhPdl: false,
      showPwhPwl: false,
      showOrb: false,
      orbMinutes: 30,
      showVolumeProfile: false,
      showSmcSwings: false,
      showSmcBosChoch: false,
      showSmcFvg: false,
      showSmcOrderBlocks: false,
      showCvdPane: false,
      showFootprintClusters: false,
      showDerivativesPane: false,
      showLiquidations: false,
      showNewsMarkers: true,
      pauseReplayBeforeNews: true,
      pauseMinutesBeforeNews: 5,
      showReplayTradeMarkers: true,
      autoSnapshotOnExit: true,
      accountBalance: 10000,
      riskPercent: 1,
      defaultLeverage: 10,
      renkoBrickSize: 0,
      liveStreamingEnabled: true,
      showMtfMatrix: false,
      showComparisonOverlay: false,
      showCorrelationPane: false,
      showPropSimulator: false,
      showMobileQuickBar: true,
      webhookAlertsEnabled: false,
      magnetStrength: 'strong',
      blindReplayMode: false,
    },
  };
}

export function mergeChartSettings(raw: Partial<ChartSettings> | null | undefined, theme: ThemeMode = 'dark'): ChartSettings {
  const base = defaultChartSettings(theme);
  if (!raw) return base;
  return {
    symbol: { ...base.symbol, ...(raw.symbol ?? {}) },
    statusLine: { ...base.statusLine, ...(raw.statusLine ?? {}) },
    scales: { ...base.scales, ...(raw.scales ?? {}) },
    canvas: { ...base.canvas, ...(raw.canvas ?? {}) },
    trading: { ...base.trading, ...(raw.trading ?? {}) },
    alertsEvents: { ...base.alertsEvents, ...(raw.alertsEvents ?? {}) },
    overlays: { ...base.overlays, ...(raw.overlays ?? {}) },
  };
}

export const BUILTIN_CHART_TEMPLATES: readonly ChartSettingsTemplate[] = [
  { id: 'preset_dark', name: 'Classic Dark', settings: defaultChartSettings('dark') },
  { id: 'preset_light', name: 'Daytime Light', settings: defaultChartSettings('light') },
  {
    id: 'preset_backtest',
    name: 'Backtest Clean (No Clutter)',
    settings: {
      ...defaultChartSettings('dark'),
      canvas: {
        ...defaultChartSettings('dark').canvas,
        bgMode: 'solid',
        bgColor1: '#0d1117',
        gridMode: 'none',
      },
      scales: {
        ...defaultChartSettings('dark').scales,
        showWatermark: true,
        watermarkOpacity: 8,
        showHighLowLines: true,
      },
      alertsEvents: {
        ...defaultChartSettings('dark').alertsEvents,
        showAlertLines: false,
        showGapBands: true,
        showRepaintBadge: true,
      },
    },
  },
];

export const DEFAULT_INDICATOR_COLORS: Record<string, string> = {
  SMA: '#eab308',
  EMA: '#2962ff',
  WMA: '#a855f7',
  VWAP: '#06b6d4',
  RSI: '#c084fc',
  MACD: '#2962ff',
  'Bollinger Bands': '#64748b',
  ATR: '#fb7185',
  Stochastic: '#34d399',
  ADX: '#38bdf8',
  Supertrend: '#f97316',
  Ichimoku: '#38bdf8',
  'Standard Pivots': '#facc15',
  Volume: '#26a69a',
  Donchian: '#14b8a6',
};

export function defaultIndicatorConfig(name: string): IndicatorConfig {
  const defaults: Record<string, Partial<IndicatorConfig>> = {
    SMA: { length: 20 },
    EMA: { length: 20 },
    WMA: { length: 20 },
    RSI: { length: 14 },
    ATR: { length: 14 },
    ADX: { length: 14 },
    'Bollinger Bands': { length: 20, multiplier: 2 },
    Donchian: { length: 20 },
    Supertrend: { length: 10, multiplier: 3 },
    MACD: { length: 12, length2: 26, multiplier: 9 },
    Stochastic: { length: 14, length2: 3 },
  };
  const d = defaults[name] ?? {};
  return {
    length: d.length ?? 14,
    length2: d.length2 ?? 26,
    multiplier: d.multiplier ?? 2,
    source: 'close',
    color: DEFAULT_INDICATOR_COLORS[name] ?? '#2962ff',
    width: 1.5,
    visible: true,
    visibility: { ...ALL_VISIBILITY_ON },
  };
}

export function isIndicatorVisibleOnTimeframe(cfg: IndicatorConfig, tf: Timeframe | undefined): boolean {
  if (!cfg.visible) return false;
  if (!tf) return true;
  if (tf === '1m' || tf === '5m' || tf === '15m') return cfg.visibility.minutes;
  if (tf === '1h' || tf === '4h') return cfg.visibility.hours;
  if (tf === '1d') return cfg.visibility.days;
  return true;
}

export function timeframeDurationMs(tf: Timeframe | undefined): number {
  switch (tf) {
    case '1m': return 60_000;
    case '5m': return 5 * 60_000;
    case '15m': return 15 * 60_000;
    case '1h': return 60 * 60_000;
    case '4h': return 4 * 60 * 60_000;
    case '1d': return 24 * 60 * 60_000;
    default: return 60_000;
  }
}

export function createEmptyChartTemplateStore(): ChartSettingsTemplateStore {
  return { templates: [] };
}

export function createEmptyIndicatorTemplateStore(): IndicatorTemplateStore {
  return { templates: [] };
}
