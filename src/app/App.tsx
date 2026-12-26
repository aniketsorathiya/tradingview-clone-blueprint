import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatScaledPrice,
  type AlertRule,
  type CoordinateAnchor,
  type DrawingKind,
  type DrawingObject,
  type ExecutionCostConfig,
  type GapSegment,
  type PriceBasis,
  type ReplaySessionCheckpoint,
  type SaveAllRequest,
  type Timeframe,
} from '../contracts';
import { AlertEvaluator, type AlertTriggerEvent } from '../modules/alert_system/alertEngine';
import type { ChartSeriesStyle, IndicatorPlotLine } from '../modules/chart_engine/canvasRenderer';
import { ChartPane } from '../modules/chart_engine/ChartPane';
import type { PriceScaleMode } from '../modules/chart_engine/scales';
import {
  aggregateCandles,
  calendarForSymbol,
  detectDecimalScale,
  detectGaps,
  detectVolumeScale,
  parseOhlcvCsv,
  type CsvImportResult,
} from '../modules/data_layer/marketDataEngine';
import {
  DUKASCOPY_INSTRUMENTS,
  DUKASCOPY_VENUE,
  buildDukascopyFetchCommand,
  dukascopyScaleForSymbol,
} from '../modules/data_layer/dukascopy';
import {
  fetchCandlesDirect,
  fetchHistoricalDerivatives,
  fetchHistoricalOrderBook,
  fetchProviderStatus,
  type DirectProviderId,
  type HistoricalOrderBookSnapshot,
  type OrderFlowBar,
} from '../modules/data_layer/directProvider';
import {
  clearCachedDatasets,
  listCachedDatasets,
  putCachedDataset,
  type CachedDatasetEntry,
} from '../modules/data_layer/localDatasetCache';
import { playAlertChime, sendDesktopNotification } from '../modules/alert_system/soundAlert';
import { findUpcomingHighImpactNews, parseNewsEventsCsv, type EconomicNewsEvent } from '../modules/chart_engine/newsEvents';
import {
  evaluateReplayPaperOrders,
  moveOrderToBreakEven,
  type ReplayClosedPaperTrade,
} from '../modules/replay_engine/replayOrderEngine';
import { DEFAULT_PROP_CONFIG, evaluatePropChallenge, type PropChallengeConfig } from '../modules/replay_engine/propSimulator';
import { buildReplayHtmlReport } from '../modules/replay_engine/replayReportExport';
import { connectBinanceKlineStream, type LiveStreamState } from '../modules/data_layer/liveStream';
import { alignComparisonSeries, computeRollingCorrelation } from '../modules/chart_engine/correlationEngine';
import { computeMtfTrendMatrix } from '../modules/indicator_engine/mtfMatrix';
import { filterCandlesBySession, runMonteCarlo, type MonteCarloSummary, type SessionFilterId } from '../modules/indicator_engine/monteCarlo';
import {
  MobileQuickBar,
  MtfMatrixWidget,
  PostTradeReviewCard,
  PropSimulatorWidget,
} from '../modules/chart_engine/PowerToolsUI';
import { optimizePineStrategy, patchFastSlow, type OptimizationRow } from '../modules/indicator_engine/pineOptimizer';
import type { ChartLiquidationMarker, ChartPaperOrderLine, ChartTradeMarker } from '../modules/chart_engine/canvasRenderer';
import {
  bulkDeleteDrawingsSafe,
  bulkSetDrawingLock,
  bulkSetDrawingVisibility,
  cloneDrawing,
  createDrawing,
  deleteDrawingSafe,
  renameDrawing,
  reorderDrawing,
  toggleDrawingLock,
  toggleDrawingVisibility,
  updateDrawingAnchors,
  updateDrawingStyle,
} from '../modules/drawing_tools/drawingEngine';
import {
  createEmptyTemplateStore,
  defaultStyleForKind,
  kindDisplayName,
  type DrawingStyleConfig,
  type DrawingTemplateStore,
  type ThemeMode,
} from '../modules/drawing_tools/drawingSettings';
import { DrawingSettingsModal, FloatingDrawingToolbar } from '../modules/drawing_tools/DrawingSettingsUI';
import { CategorizedDrawingRail, FloatingFavoritesToolbar } from '../modules/drawing_tools/CategorizedToolbarUI';
import { getToolEntry, isCursorModeId, type CursorModeId } from '../modules/drawing_tools/toolCatalog';
import {
  ALL_CHART_STYLES,
  loadFavoritesState,
  reorderFavoriteItem,
  saveFavoritesState,
  toggleFavoriteItem,
  type FavoritesState,
} from '../modules/drawing_tools/favoritesStore';
import type { IndicatorLegendBarProps, IndicatorLegendItem } from '../modules/chart_engine/IndicatorLegendBar';
import {
  createEmptyChartTemplateStore,
  createEmptyIndicatorTemplateStore,
  defaultChartSettings,
  defaultIndicatorConfig,
  isIndicatorVisibleOnTimeframe,
  mergeChartSettings,
  type ChartSettings,
  type ChartSettingsTemplateStore,
  type IndicatorConfig,
  type IndicatorTemplateStore,
  type PriceSource,
} from '../modules/chart_engine/chartSettings';
import { ChartSettingsModal, IndicatorSettingsModal } from '../modules/chart_engine/ChartSettingsUI';
import {
  THEME_STORE_STORAGE_KEY,
  applyThemeCssVars,
  applyThemeToChartSettings,
  clearThemeCssVars,
  createEmptyThemeStore,
  findThemeById,
  mergeThemeStore,
  type ChartThemePreset,
  type ChartThemeStore,
} from '../modules/chart_engine/chartThemes';
import { ThemeStudioModal } from '../modules/chart_engine/ThemeStudioModal';
import {
  AlertClockIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarJumpIcon,
  CameraIcon,
  CandlesIcon,
  EyeOffIcon,
  EyeOpenIcon,
  FullscreenIcon,
  GridLayoutIcon,
  HexagonGearIcon,
  IndicatorsFxIcon,
  LockClosedIcon,
  LockOpenIcon,
  PencilIcon,
  PlusCircleIcon,
  RedoIcon,
  SearchIcon,
  SettingsGearIcon,
  TrashIcon,
  UndoIcon,
  DomLadderIcon,
  KeyboardIcon,
  OrderPanelIcon,
  ScreenerIcon,
} from '../components/TvIcons';
import type { ChartNavCommand } from '../modules/chart_engine/ChartPane';
import {
  moveCurrentLine,
  toggleLineComments,
  TRADINGVIEW_HOTKEYS,
} from '../modules/shortcuts/hotkeyCatalog';
import {
  DomLadderDrawer,
  GoToDateModal,
  HotkeysHelpModal,
  IntervalJumpModal,
  LoadLayoutModal,
  OrderPanelDrawer,
  QuickSearchModal,
  ScreenerModal,
  SymbolNoteModal,
  SymbolSearchModal,
  WatchlistPickerModal,
  type CommandItem,
  type PaperOrder,
  type ScreenerRow,
  type SymbolSearchOption,
} from '../modules/shortcuts/ShortcutsUI';
import {
  BUILTIN_INDICATOR_NAMES,
  calcADX,
  calcATR,
  calcBollingerBands,
  calcDonchian,
  calcEMA,
  calcIchimoku,
  calcMACD,
  calcRSI,
  calcSMA,
  calcStandardPivots,
  calcStochastic,
  calcSupertrend,
  calcVWAP,
  calcWMA,
} from '../modules/indicator_engine/builtins';
import { runPineScript } from '../modules/indicator_engine/pineVm';
import { LoopFreeSyncBus, paneCountForPreset, type LayoutPreset } from '../modules/layout_manager/syncBus';
import { FrameMetricsCollector } from '../modules/performance_guard/performanceGuard';
import { ReplayController, inspectReplayCostPolicy, type ReplaySnapshot } from '../modules/replay_engine/replayEngine';
import {
  getStorageHealth,
  invokeSaveAllState,
  loadBrowserSavedSnapshot,
  type NativeHealthResult,
} from '../modules/workspace_persistence/persistenceClient';
import {
  attachGlobalSaveShortcut,
  createSaveController,
  type SaveControllerState,
} from '../modules/workspace_persistence/saveController';
import { TradingJournal, createEmptyJournalPayload } from '../modules/trading_journal/TradingJournal';
import { classifySessionUtc, computeRMultiple } from '../modules/trading_journal/csvIngestion';
import type { JournalPersistPayload, JournalTrade } from '../modules/trading_journal/types';

interface LoadedDataset {
  id: string;
  venue: string;
  symbol: string;
  baseTimeframe: Timeframe;
  priceBasis: PriceBasis;
  priceScale: number;
  importResult: CsvImportResult;
}

interface AlertLogRow {
  uid: string;
  event: AlertTriggerEvent;
}

const TIMEFRAMES: readonly Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d'];
const TIMEFRAME_MS: Record<Timeframe, number> = {
  '1s': 1_000,
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
  '1w': 604_800_000,
  '1M': 2_592_000_000,
};
const SPEEDS = [0.5, 1, 2, 5, 10, 25] as const;

const DEFAULT_COSTS: ExecutionCostConfig = {
  spread_points: 20,
  slippage_points: 5,
  commission_bps: 0.5,
  explicit_gross_no_cost_mode: false,
  intrabar_conflict_policy: 'worst_case_sl_first',
};

const DEFAULT_PINE_SOURCE = `// Meridian Pine-like Sandbox (deterministic, zero look-ahead)
strategy("EMA 9 / 21 Cross")
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
plot(fast, color="#2962ff", title="EMA 9")
plot(slow, color="#f59e0b", title="EMA 21")
strategy.entry("Long", strategy.long, when=ta.crossover(fast, slow))`;

type SideTab = 'watchlist' | 'indicators' | 'drawings' | 'alerts' | 'data';

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return window.localStorage.getItem('meridian_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [chartSettings, setChartSettings] = useState<ChartSettings>(() => {
    let t: ThemeMode = 'light';
    try {
      t = window.localStorage.getItem('meridian_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      t = 'light';
    }
    return defaultChartSettings(t);
  });
  const [rangeRequest, setRangeRequest] = useState<{ bars: number | 'all'; nonce: number } | null>(null);
  const [utcClock, setUtcClock] = useState(() => new Date().toISOString().slice(11, 19));
  const [chartTemplates, setChartTemplates] = useState<ChartSettingsTemplateStore>(() => createEmptyChartTemplateStore());
  const [chartSettingsOpen, setChartSettingsOpen] = useState(false);
  const chartSettingsSnapshotRef = useRef<ChartSettings | null>(null);
  const [themeStore, setThemeStore] = useState<ChartThemeStore>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORE_STORAGE_KEY);
      if (saved) return mergeThemeStore(JSON.parse(saved));
    } catch {
      // ignore malformed storage
    }
    return createEmptyThemeStore();
  });
  const [themeStudioOpen, setThemeStudioOpen] = useState(false);
  const activeChartTheme = useMemo(
    () => findThemeById(themeStore, themeStore.activeThemeId),
    [themeStore],
  );
  const [indicatorConfigs, setIndicatorConfigs] = useState<Record<string, IndicatorConfig>>({});
  const [indicatorTemplates, setIndicatorTemplates] = useState<IndicatorTemplateStore>(() => createEmptyIndicatorTemplateStore());
  const [editingIndicator, setEditingIndicator] = useState<string | null>(null);
  const [indTplName, setIndTplName] = useState('');
  const [favorites, setFavorites] = useState<FavoritesState>(() => loadFavoritesState());
  useEffect(() => { saveFavoritesState(favorites); }, [favorites]);
  const [cursorMode, setCursorMode] = useState<CursorModeId>('cursor_cross');
  const [stayInDrawingMode, setStayInDrawingMode] = useState(false);
  const [indicatorsHidden, setIndicatorsHidden] = useState(false);
  const [ordersHidden, setOrdersHidden] = useState(false);
  const [syncDrawings, setSyncDrawings] = useState(false);
  const [magnetSnapIndicators, setMagnetSnapIndicators] = useState(true);
  const [tfMenuOpen, setTfMenuOpen] = useState(false);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [customResOpen, setCustomResOpen] = useState(false);
  const [customResInput, setCustomResInput] = useState('');
  const [compareOpen, setCompareOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [indicatorLegendCollapsed, setIndicatorLegendCollapsed] = useState(false);
  const [indicatorZOrder, setIndicatorZOrder] = useState<Record<string, number>>({});
  const [indicatorClones, setIndicatorClones] = useState<Array<{ key: string; baseName: string }>>([]);
  const [appMode, setAppMode] = useState<'chart' | 'journal'>('chart');
  const [journalData, setJournalData] = useState<JournalPersistPayload>(() => createEmptyJournalPayload());
  const [storage, setStorage] = useState<NativeHealthResult | null>(null);
  const [datasets, setDatasets] = useState<readonly LoadedDataset[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [chartStyle, setChartStyle] = useState<ChartSeriesStyle>('candles');
  const [priceScaleMode, setPriceScaleMode] = useState<PriceScaleMode>('linear');
  const [layoutPreset, setLayoutPreset] = useState<LayoutPreset>('1x1');
  const [focusedPane, setFocusedPane] = useState(0);
  const [showVolume, setShowVolume] = useState(true);

  // Drawings, Settings Modal, Templates & Undo/Redo Stack
  const [activeTool, setActiveTool] = useState<DrawingKind | 'cursor'>('cursor');
  const [magnetEnabled, setMagnetEnabled] = useState(true);
  const [pendingAnchors, setPendingAnchors] = useState<CoordinateAnchor[]>([]);
  const [drawings, setDrawings] = useState<DrawingObject[]>([]);
  const [drawingTemplates, setDrawingTemplates] = useState<DrawingTemplateStore>(() => createEmptyTemplateStore());
  const [settingsDrawingId, setSettingsDrawingId] = useState<string | null>(null);
  const settingsSnapshotRef = useRef<DrawingObject[] | null>(null);
  const [selectedTreeIds, setSelectedTreeIds] = useState<Set<string>>(() => new Set());
  const [renamingDrawingId, setRenamingDrawingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [undoStack, setUndoStack] = useState<DrawingObject[][]>([]);
  const [redoStack, setRedoStack] = useState<DrawingObject[][]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [drawingError, setDrawingError] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState('Setup note');

  // Indicators & Pine-like Script Editor
  const [enabledIndicators, setEnabledIndicators] = useState<Set<string>>(() => new Set(['EMA', 'VWAP', 'Volume']));
  const [pineOpen, setPineOpen] = useState(false);
  const [pineSource, setPineSource] = useState(DEFAULT_PINE_SOURCE);
  const [costs, setCosts] = useState<ExecutionCostConfig>(DEFAULT_COSTS);

  // Alerts, Watchlist & Side Panels
  const [sideTab, setSideTab] = useState<SideTab>('watchlist');
  const [alertRules, setAlertRules] = useState<AlertRule[]>([]);
  const [alertLogs, setAlertLogs] = useState<AlertLogRow[]>([]);
  const [alertPriceInput, setAlertPriceInput] = useState('');
  const [alertCondInput, setAlertCondInput] = useState<AlertRule['condition']>('cross_any');
  const [alertFreqInput, setAlertFreqInput] = useState<AlertRule['frequency']>('once_per_bar');
  const [wlSymbolInput, setWlSymbolInput] = useState('');
  const [wlVenueInput, setWlVenueInput] = useState('twelvedata');
  const [watchlist, setWatchlist] = useState<{ venue: string; symbol: string }[]>([
    { venue: 'twelvedata', symbol: 'XAUUSD' },
    { venue: 'twelvedata', symbol: 'EURUSD' },
    { venue: 'twelvedata', symbol: 'GBPUSD' },
    { venue: 'twelvedata', symbol: 'USDJPY' },
    { venue: 'binance_spot', symbol: 'BTCUSDT' },
  ]);

  // TradingView Hotkeys & New Tools State
  const [priceScaleInverted, setPriceScaleInverted] = useState(false);
  const [navCommand, setNavCommand] = useState<ChartNavCommand | null>(null);
  const [maximizedPane, setMaximizedPane] = useState<number | null>(null);
  const [drawingsHidden, setDrawingsHidden] = useState(false);
  const [copiedDrawing, setCopiedDrawing] = useState<DrawingObject | null>(null);
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [shiftHeld, setShiftHeld] = useState(false);

  // Modals & Drawers
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [symbolSearchQuery, setSymbolSearchQuery] = useState<string | null>(null);
  const [intervalJumpVal, setIntervalJumpVal] = useState<string | null>(null);
  const [gotoDateOpen, setGotoDateOpen] = useState(false);
  const [symbolNoteOpen, setSymbolNoteOpen] = useState(false);
  const [loadLayoutOpen, setLoadLayoutOpen] = useState(false);
  const [wlPickerOpen, setWlPickerOpen] = useState(false);
  const [screenerOpen, setScreenerOpen] = useState(false);
  const [hotkeysHelpOpen, setHotkeysHelpOpen] = useState(false);

  // Multi-watchlist, Flags & Symbol Notes (persisted in localStorage)
  const [namedWatchlists, setNamedWatchlists] = useState<Record<string, { venue: string; symbol: string }[]>>({
    Default: [
      { venue: DUKASCOPY_VENUE, symbol: 'XAUUSD' },
      { venue: DUKASCOPY_VENUE, symbol: 'EURUSD' },
      { venue: DUKASCOPY_VENUE, symbol: 'GBPUSD' },
      { venue: DUKASCOPY_VENUE, symbol: 'USDJPY' },
      { venue: 'binance_spot', symbol: 'BTCUSDT' },
    ],
    'FX & Metals': [
      { venue: DUKASCOPY_VENUE, symbol: 'XAUUSD' },
      { venue: DUKASCOPY_VENUE, symbol: 'EURUSD' },
      { venue: DUKASCOPY_VENUE, symbol: 'GBPUSD' },
      { venue: DUKASCOPY_VENUE, symbol: 'USDJPY' },
    ],
    Crypto: [
      { venue: 'binance_spot', symbol: 'BTCUSDT' },
      { venue: 'cryptohftdata', symbol: 'ETHUSDT' },
      { venue: 'cryptohftdata', symbol: 'SOLUSDT' },
    ],
  });
  const [activeWatchlistName, setActiveWatchlistName] = useState('Default');
  const [flaggedSymbols, setFlaggedSymbols] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem('meridian_flagged_symbols');
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
    } catch {
      return new Set();
    }
  });
  const [symbolNotes, setSymbolNotes] = useState<Record<string, string>>(() => {
    try {
      const raw = window.localStorage.getItem('meridian_symbol_notes');
      return raw ? (JSON.parse(raw) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });

  // Paper Trading / Replay Sim Order Panel & DOM Ladder
  const [orderPanelOpen, setOrderPanelOpen] = useState(false);
  const [orderPresetSide, setOrderPresetSide] = useState<'buy' | 'sell'>('buy');
  const [orderPresetType, setOrderPresetType] = useState<'market' | 'limit' | 'stop'>('market');
  const [oneClickTrading, setOneClickTrading] = useState(false);
  const [paperOrders, setPaperOrders] = useState<PaperOrder[]>([]);
  const [domOpen, setDomOpen] = useState(false);
  const [domCenterNonce, setDomCenterNonce] = useState(0);

  // Pine Editor enhancements
  const [pineConsoleOpen, setPineConsoleOpen] = useState(false);
  const [pineFindOpen, setPineFindOpen] = useState(false);
  const [pineFindText, setPineFindText] = useState('');
  const [pineReplaceText, setPineReplaceText] = useState('');
  const [pineCompileCount, setPineCompileCount] = useState(0);
  const pineEditorRef = useRef<HTMLTextAreaElement | null>(null);
  const pineFileInputRef = useRef<HTMLInputElement | null>(null);

  // Desktop-like Workspace Tabs
  const [wsTabs, setWsTabs] = useState<{ id: string; label: string; datasetId: string | null; timeframe: Timeframe }[]>([
    { id: 'tab_1', label: 'Chart 1', datasetId: null, timeframe: '15m' },
  ]);
  const [activeTabId, setActiveTabId] = useState('tab_1');
  const [closedTabs, setClosedTabs] = useState<{ id: string; label: string; datasetId: string | null; timeframe: Timeframe }[]>([]);

  // All 14 Advanced Feature States
  const [orderFlowBySymbol, setOrderFlowBySymbol] = useState<Record<string, OrderFlowBar[]>>({});
  const [l2Snapshot, setL2Snapshot] = useState<HistoricalOrderBookSnapshot | null>(null);
  const [l2Status, setL2Status] = useState<string | null>(null);
  const [derivativesPoints, setDerivativesPoints] = useState<{ utcTs: number; value: number; label?: string }[]>([]);
  const [liquidations, setLiquidations] = useState<ChartLiquidationMarker[]>([]);
  const [newsEvents, setNewsEvents] = useState<EconomicNewsEvent[]>([]);
  const newsFileInputRef = useRef<HTMLInputElement | null>(null);
  const [replayPaperClosed, setReplayPaperClosed] = useState<ReplayClosedPaperTrade[]>([]);
  const [replayTradeSnapshots, setReplayTradeSnapshots] = useState<Record<string, string>>({});
  const [paneTimeframes, setPaneTimeframes] = useState<Record<number, Timeframe>>({});
  const [pineOptOpen, setPineOptOpen] = useState(false);
  const [pineOptRows, setPineOptRows] = useState<OptimizationRow[]>([]);
  const [cachedDatasetsList, setCachedDatasetsList] = useState<CachedDatasetEntry[]>([]);

  // Round-2 Power Tool States (Live WS, Review Card, Prop Sim, Comparison, Monte Carlo, Checklist, Webhooks)
  const [liveStreamState, setLiveStreamState] = useState<LiveStreamState>('OFF');
  const [reviewTrade, setReviewTrade] = useState<ReplayClosedPaperTrade | null>(null);
  const [propConfig, setPropConfig] = useState<PropChallengeConfig>(DEFAULT_PROP_CONFIG);
  const [compSymbol, setCompSymbol] = useState('EUR/USD');
  const [compDataset, setCompDataset] = useState<LoadedDataset | null>(null);
  const [compStatus, setCompStatus] = useState<string | null>(null);
  const [monteCarloRes, setMonteCarloRes] = useState<MonteCarloSummary | null>(null);
  const [sessionFilter, setSessionFilter] = useState<SessionFilterId>('all');
  const [webhookStatus, setWebhookStatus] = useState<{ telegramConfigured: boolean; discordConfigured: boolean }>({
    telegramConfigured: false,
    discordConfigured: false,
  });
  const [checklistItems] = useState<string[]>([
    'HTF bias aligned',
    'Inside session / Killzone',
    'No HIGH news within 15m',
    'R:R ≥ 2 after costs',
  ]);
  const [checklistChecked, setChecklistChecked] = useState<Set<number>>(() => new Set([0, 1, 2, 3]));
  const [blindRevealed, setBlindRevealed] = useState(false);

  useEffect(() => {
    void listCachedDatasets().then(setCachedDatasetsList);
    void fetch('/api/webhook-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { telegramConfigured?: boolean; discordConfigured?: boolean } | null) => {
        if (d) {
          setWebhookStatus({
            telegramConfigured: Boolean(d.telegramConfigured),
            discordConfigured: Boolean(d.discordConfigured),
          });
        }
      })
      .catch(() => {});
  }, []);

  // CSV Import Modal State
  const [importOpen, setImportOpen] = useState(false);
  const [impVenue, setImpVenue] = useState('dukascopy');
  const [impSymbol, setImpSymbol] = useState('XAUUSD');
  const [impTf, setImpTf] = useState<Timeframe>('15m');
  const [impBasis, setImpBasis] = useState<PriceBasis>('bid');
  const [impScale, setImpScale] = useState(3);
  const [impError, setImpError] = useState<string | null>(null);
  const [impRejectSample, setImpRejectSample] = useState<string[]>([]);

  // Direct Data Provider state (auto-loads using server-side .env.local API keys — CSV is optional!)
  const [twelvedataConfigured, setTwelvedataConfigured] = useState(false);
  const [cryptohftdataConfigured, setCryptohftdataConfigured] = useState(false);
  const [fetchingKey, setFetchingKey] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const autoLoadedRef = useRef(false);
  const latestReqSeqRef = useRef(0);
  const handleDirectFetchRef = useRef<(opts: {
    provider: DirectProviderId;
    symbol: string;
    timeframe: Timeframe;
    basis: PriceBasis;
    limit?: number;
    exchange?: string;
    hours?: number;
    skipDirty?: boolean;
  }) => Promise<void>>(async () => {});

  // #1 Priority: Replay State
  const replayCtrlRef = useRef<ReplayController | null>(null);
  const pendingReplayCheckpointRef = useRef<ReplaySessionCheckpoint | null>(null);
  const [replayEnabled, setReplayEnabled] = useState(false);
  const [replaySnap, setReplaySnap] = useState<ReplaySnapshot | null>(null);
  const [bookmarkLabel, setBookmarkLabel] = useState('');
  const [showBookmarks, setShowBookmarks] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Crosshair sync & Performance Guard
  const syncBusRef = useRef(new LoopFreeSyncBus());
  const alertEvalRef = useRef(new AlertEvaluator());
  const alertUidRef = useRef(0);
  const perfRef = useRef(new FrameMetricsCollector(120));
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [syncedCrosshair, setSyncedCrosshair] = useState<{ origin: number; pos: { xRatio: number; yRatio: number } | null }>({ origin: -1, pos: null });
  const [fpsText, setFpsText] = useState('60 FPS');

  const [saveState, setSaveState] = useState<SaveControllerState>({
    phase: 'clean',
    isDirty: false,
    lastSavedAtUtc: null,
    lastBackend: null,
    lastReceipt: null,
    lastError: null,
    pendingCount: 0,
  });

  const activeDataset = useMemo(
    () => datasets.find((d) => d.id === activeDatasetId) ?? datasets[0] ?? null,
    [datasets, activeDatasetId],
  );

  // Hydrate browser-saved workspace snapshot on startup (honest local fallback when Tauri SQLite is offline).
  const applyRestoredSnapshot = useCallback((snap: SaveAllRequest) => {
    try {
      const layout = JSON.parse(snap.workspace.layout_json) as {
        grid?: LayoutPreset;
        timeframe?: Timeframe;
        chartStyle?: ChartSeriesStyle;
        priceScaleMode?: PriceScaleMode;
        enabledIndicators?: string[];
      };
      if (layout.grid) setLayoutPreset(layout.grid);
      if (layout.timeframe) setTimeframe(layout.timeframe);
      if (layout.chartStyle) setChartStyle(layout.chartStyle);
      if (layout.priceScaleMode) setPriceScaleMode(layout.priceScaleMode);
      if (Array.isArray(layout.enabledIndicators)) {
        setEnabledIndicators(new Set(layout.enabledIndicators));
        setShowVolume(layout.enabledIndicators.includes('Volume'));
      }
    } catch {
      // ignore malformed optional layout fields
    }
    if (Array.isArray(snap.drawings)) setDrawings(snap.drawings as unknown as DrawingObject[]);
    if (Array.isArray(snap.scripts) && snap.scripts[0]) {
      const sc = snap.scripts[0] as { source_code?: string };
      if (typeof sc.source_code === 'string') setPineSource(sc.source_code);
    }
    if (Array.isArray(snap.watchlists) && snap.watchlists[0]) {
      const wl = snap.watchlists[0] as { items?: { venue: string; symbol: string }[] };
      if (Array.isArray(wl.items) && wl.items.length > 0) {
        setWatchlist(wl.items.map((it) => ({ venue: it.venue, symbol: it.symbol })));
      }
    }
    if (Array.isArray(snap.alert_rules)) {
      const rules: AlertRule[] = [];
      for (const r of snap.alert_rules) {
        const raw = (r as { rule_json?: string }).rule_json;
        if (typeof raw === 'string') {
          try {
            rules.push(JSON.parse(raw) as AlertRule);
          } catch {
            // skip invalid alert entry
          }
        }
      }
      setAlertRules(rules);
    }
    for (const st of snap.settings) {
      if (st.key === 'costs') {
        try {
          setCosts(JSON.parse(st.value_json) as ExecutionCostConfig);
        } catch {
          // keep default
        }
      } else if (st.key === 'magnet_enabled') {
        setMagnetEnabled(st.value_json === 'true');
      } else if (st.key === 'theme') {
        if (st.value_json === 'light' || st.value_json === 'dark') {
          setTheme(st.value_json);
        } else {
          try {
            const parsedTheme = JSON.parse(st.value_json);
            if (parsedTheme === 'light' || parsedTheme === 'dark') setTheme(parsedTheme);
          } catch {
            // keep default
          }
        }
      } else if (st.key === 'drawing_templates_v1') {
        try {
          const parsedTpl = JSON.parse(st.value_json) as Partial<DrawingTemplateStore>;
          if (parsedTpl && Array.isArray(parsedTpl.templates)) {
            setDrawingTemplates({
              templates: parsedTpl.templates,
              defaultsByKind: parsedTpl.defaultsByKind ?? {},
            });
          }
        } catch {
          // ignore malformed template store
        }
      } else if (st.key === 'chart_settings_v1') {
        try {
          setChartSettings(mergeChartSettings(JSON.parse(st.value_json) as Partial<ChartSettings>, theme));
        } catch {
          // keep default
        }
      } else if (st.key === 'chart_templates_v1') {
        try {
          const pt = JSON.parse(st.value_json) as Partial<ChartSettingsTemplateStore>;
          if (pt && Array.isArray(pt.templates)) setChartTemplates({ templates: pt.templates });
        } catch {
          // ignore
        }
      } else if (st.key === 'chart_theme_store_v1') {
        try {
          setThemeStore(mergeThemeStore(JSON.parse(st.value_json)));
        } catch {
          // ignore
        }
      } else if (st.key === 'indicator_configs_v1') {
        try {
          const pc = JSON.parse(st.value_json) as Record<string, IndicatorConfig>;
          if (pc && typeof pc === 'object') setIndicatorConfigs(pc);
        } catch {
          // ignore
        }
      } else if (st.key === 'indicator_templates_v1') {
        try {
          const pit = JSON.parse(st.value_json) as Partial<IndicatorTemplateStore>;
          if (pit && Array.isArray(pit.templates)) setIndicatorTemplates({ templates: pit.templates });
        } catch {
          // ignore
        }
      } else if (st.key === 'trading_journal_v1') {
        try {
          const parsed = JSON.parse(st.value_json) as Partial<JournalPersistPayload>;
          if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.trades)) {
            const base = createEmptyJournalPayload();
            setJournalData({
              schemaVersion: 1,
              trades: parsed.trades,
              benchmarkTrades: Array.isArray(parsed.benchmarkTrades) ? parsed.benchmarkTrades : [],
              accounts: Array.isArray(parsed.accounts) && parsed.accounts.length > 0 ? parsed.accounts : base.accounts,
              rules: parsed.rules ? { ...base.rules, ...parsed.rules } : base.rules,
              periodNotes: parsed.periodNotes ?? {},
            });
          }
        } catch {
          // keep default empty journal if setting JSON is corrupted
        }
      }
    }
    if (snap.replay_sessions.length > 0) {
      pendingReplayCheckpointRef.current = snap.replay_sessions[0]!;
    }
  }, []);

  useEffect(() => {
    void getStorageHealth().then((res) => {
      setStorage(res);
      if (!res.connected) {
        const saved = loadBrowserSavedSnapshot();
        if (saved) {
          applyRestoredSnapshot(saved);
          setNotice('Restored saved workspace from browser localStorage. Re-import your CSV to resume any saved Replay checkpoint.');
        }
      }
    });
  }, [applyRestoredSnapshot]);

  useEffect(() => {
    void fetchProviderStatus().then((status) => {
      setTwelvedataConfigured(status.twelvedataConfigured);
      setCryptohftdataConfigured(status.cryptohftdataConfigured);
      if (!autoLoadedRef.current) {
        autoLoadedRef.current = true;
        if (status.twelvedataConfigured) {
          void handleDirectFetchRef.current({
            provider: 'twelvedata',
            symbol: 'XAU/USD',
            timeframe: '15m',
            basis: 'mid',
            limit: 300,
            skipDirty: true,
          });
        } else {
          void handleDirectFetchRef.current({
            provider: 'binance_spot',
            symbol: 'BTCUSDT',
            timeframe: '15m',
            basis: 'last',
            limit: 300,
            skipDirty: true,
          });
        }
      }
    });
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('meridian_theme', theme);
    } catch {
      // ignore storage quota errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORE_STORAGE_KEY, JSON.stringify(themeStore));
    } catch {
      // ignore storage quota errors
    }
    if (activeChartTheme) {
      applyThemeCssVars(activeChartTheme);
    }
  }, [themeStore, activeChartTheme]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setUtcClock(new Date().toISOString().slice(11, 19));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleTakeSnapshot = useCallback(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.chart-pane-focused canvas') ?? document.querySelector<HTMLCanvasElement>('canvas');
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `meridian-${activeDataset?.symbol ?? 'chart'}-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    setNotice('Saved chart snapshot PNG.');
  }, [activeDataset?.symbol]);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  }, []);

  const collectSnapshot = useCallback(
    (saveId: string, trigger: 'manual_ctrl_s' | 'auto_save' | 'pre_close'): SaveAllRequest => {
      const replaySessions: ReplaySessionCheckpoint[] = replayCtrlRef.current
        ? [replayCtrlRef.current.exportCheckpoint()]
        : [];
      return {
        save_id: saveId,
        trigger,
        workspace: {
          id: 'ws_default',
          name: 'Default Workspace',
          layout_json: JSON.stringify({
            grid: layoutPreset,
            timeframe,
            chartStyle,
            priceScaleMode,
            enabledIndicators: [...enabledIndicators],
          }),
          schema_version: 1,
        },
        drawings: drawings as unknown as Record<string, unknown>[],
        watchlists: [
          {
            id: 'wl_core',
            name: 'Core Markets',
            sort_order: 0,
            items: watchlist.map((w, idx) => ({ id: `wi_${idx}`, venue: w.venue, symbol: w.symbol, sort_order: idx })),
          },
        ],
        scripts: [
          {
            id: 'sc_main',
            name: 'Active Strategy Script',
            source_code: pineSource,
            last_audit_json: null,
            schema_version: 1,
          },
        ],
        alert_rules: alertRules.map((r) => ({
          id: r.id,
          venue: r.venue,
          symbol: r.symbol,
          timeframe: r.timeframe,
          rule_json: JSON.stringify(r),
          enabled: r.enabled,
        })),
        replay_sessions: replaySessions,
        settings: [
          { key: 'costs', value_json: JSON.stringify(costs) },
          { key: 'magnet_enabled', value_json: JSON.stringify(magnetEnabled) },
          { key: 'theme', value_json: theme },
          { key: 'drawing_templates_v1', value_json: JSON.stringify(drawingTemplates) },
          { key: 'chart_settings_v1', value_json: JSON.stringify(chartSettings) },
          { key: 'chart_templates_v1', value_json: JSON.stringify(chartTemplates) },
          { key: 'chart_theme_store_v1', value_json: JSON.stringify(themeStore) },
          { key: 'indicator_configs_v1', value_json: JSON.stringify(indicatorConfigs) },
          { key: 'indicator_templates_v1', value_json: JSON.stringify(indicatorTemplates) },
          { key: 'trading_journal_v1', value_json: JSON.stringify(journalData) },
        ],
      };
    },
    [layoutPreset, timeframe, chartStyle, priceScaleMode, enabledIndicators, drawings, watchlist, pineSource, alertRules, costs, magnetEnabled, theme, drawingTemplates, chartSettings, chartTemplates, themeStore, indicatorConfigs, indicatorTemplates, journalData],
  );

  const saveController = useMemo(
    () =>
      createSaveController({
        collectSnapshot: (id, tr) => collectSnapshot(id, tr),
        persist: invokeSaveAllState,
        onChange: setSaveState,
      }),
    [collectSnapshot],
  );

  // Evaluate Replay alerts, paper OCO orders, auto-snapshots, and high-impact news pause on every Replay step!
  const evaluateReplayAlerts = useCallback(
    (snap: ReplaySnapshot) => {
      const len = snap.window.candles.length;
      if (len < 2) return;
      const prev = snap.window.candles[len - 2]!;
      const cur = snap.window.candles[len - 1]!;
      for (const rule of alertRules) {
        if (rule.symbol !== cur.symbol) continue;
        const ev = alertEvalRef.current.evaluate({
          rule,
          prevPriceScaled: prev.close,
          curPriceScaled: cur.close,
          barOpenUtc: cur.open_time_utc,
          feedState: 'replay',
          overlappingGap: snap.hitGap,
        });
        if (ev) {
          alertUidRef.current += 1;
          const uid = `log_${alertUidRef.current}_${ev.dedupeKey}`;
          setAlertLogs((logs) => [{ uid, event: ev }, ...logs.slice(0, 49)]);
          if (chartSettings.alertsEvents.soundAlertsEnabled) playAlertChime();
          if (chartSettings.alertsEvents.desktopNotificationsEnabled) {
            sendDesktopNotification(`Meridian Alert — ${cur.symbol}`, rule.message);
          }
          if (chartSettings.overlays.webhookAlertsEnabled) {
            void fetch('/api/send-alert-webhook', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ message: `🔔 Meridian Alert (${cur.symbol}): ${rule.message}` }),
            }).catch(() => {});
          }
        }
      }

      // Real Replay Paper Order Execution (Limit/Stop/Market, partial TP1-3, trailing SL, MAE/MFE, SL-first OCO!)
      setPaperOrders((curOrders) => {
        if (curOrders.length === 0) return curOrders;
        const exec = evaluateReplayPaperOrders(curOrders, cur, costs);
        if (exec.events.length > 0) setNotice(exec.events.join(' · '));
        if (exec.newlyClosed.length > 0) {
          setReplayPaperClosed((prevClosed) => [...exec.newlyClosed, ...prevClosed]);
          setReviewTrade(exec.newlyClosed[0]!);
          if (chartSettings.overlays.autoSnapshotOnExit) {
            const canvas = document.querySelector<HTMLCanvasElement>('.chart-pane-focused canvas') ?? document.querySelector<HTMLCanvasElement>('canvas');
            if (canvas) {
              try {
                const snapUrl = canvas.toDataURL('image/png');
                setReplayTradeSnapshots((prevSnaps) => {
                  const next = { ...prevSnaps };
                  for (const tr of exec.newlyClosed) next[tr.id] = snapUrl;
                  return next;
                });
              } catch { /* ignore */ }
            }
          }
        }
        return exec.nextOrders;
      });

      // Auto-pause Replay before HIGH-impact economic news
      if (chartSettings.overlays.pauseReplayBeforeNews && newsEvents.length > 0 && replayCtrlRef.current) {
        const upcoming = findUpcomingHighImpactNews(
          newsEvents,
          prev.open_time_utc,
          cur.open_time_utc,
          chartSettings.overlays.pauseMinutesBeforeNews,
        );
        if (upcoming && snap.state === 'playing') {
          replayCtrlRef.current.pause();
          setReplaySnap(replayCtrlRef.current.getSnapshot(timeframe));
          setNotice(`⏸ Replay auto-paused ${chartSettings.overlays.pauseMinutesBeforeNews}m before HIGH news: ${upcoming.currency} ${upcoming.title}`);
        }
      }
    },
    [alertRules, chartSettings.alertsEvents, chartSettings.overlays, costs, newsEvents, timeframe],
  );

  const pushDrawingMutation = useCallback(
    (next: DrawingObject[]) => {
      setUndoStack((prev) => [...prev.slice(-29), drawings]);
      setRedoStack([]);
      setDrawings(next);
      saveController.markDirty();
    },
    [drawings, saveController],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1]!;
      setRedoStack((r) => [...r, drawings]);
      setDrawings(last);
      saveController.markDirty();
      return prev.slice(0, -1);
    });
  }, [drawings, saveController]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1]!;
      setUndoStack((u) => [...u, drawings]);
      setDrawings(last);
      saveController.markDirty();
      return prev.slice(0, -1);
    });
  }, [drawings, saveController]);

  // Global Ctrl+S / Cmd+S shortcut
  useEffect(() => {
    return attachGlobalSaveShortcut(() => {
      void saveController.saveNow('manual_ctrl_s');
    });
  }, [saveController]);

  // Comprehensive TradingView hotkey handler is installed below visibleCandles/pineResult so all actions stay in scope.

  // Replay continuous playback timer
  useEffect(() => {
    if (!replayEnabled || !replaySnap || replaySnap.state !== 'playing' || !replayCtrlRef.current) return;
    const intervalMs = Math.max(40, Math.round(600 / replaySnap.speedMultiplier));
    const timer = window.setInterval(() => {
      const ctrl = replayCtrlRef.current;
      if (!ctrl) return;
      const next = ctrl.stepForward(timeframe);
      setReplaySnap(next);
      evaluateReplayAlerts(next);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [replayEnabled, replaySnap?.state, replaySnap?.speedMultiplier, timeframe, evaluateReplayAlerts]);

  // Visible candles strictly gated by Replay firewall when Replay is ON!
  const { visibleCandles, visibleGaps } = useMemo<{ visibleCandles: readonly typeof datasets[0]['importResult']['candles'][0][]; visibleGaps: readonly GapSegment[] }>(() => {
    if (!activeDataset) return { visibleCandles: [], visibleGaps: [] };
    if (replayEnabled && replaySnap) {
      return {
        visibleCandles: replaySnap.window.candles,
        visibleGaps: replaySnap.window.gaps,
      };
    }
    const cal = calendarForSymbol(activeDataset.symbol);
    try {
      const agg = aggregateCandles(activeDataset.importResult.candles, timeframe, cal);
      return { visibleCandles: agg, visibleGaps: detectGaps(agg, cal) };
    } catch {
      return {
        visibleCandles: activeDataset.importResult.candles,
        visibleGaps: activeDataset.importResult.gaps,
      };
    }
  }, [activeDataset, timeframe, replayEnabled, replaySnap]);

  const pineResult = useMemo(() => {
    if (visibleCandles.length === 0) return null;
    return runPineScript('pine_active', pineSource, visibleCandles, costs);
  }, [pineSource, visibleCandles, costs, pineCompileCount]);

  // Persist flagged symbols & symbol notes locally
  useEffect(() => {
    try {
      window.localStorage.setItem('meridian_flagged_symbols', JSON.stringify([...flaggedSymbols]));
    } catch { /* ignore */ }
  }, [flaggedSymbols]);

  useEffect(() => {
    try {
      window.localStorage.setItem('meridian_symbol_notes', JSON.stringify(symbolNotes));
    } catch { /* ignore */ }
  }, [symbolNotes]);

  const emitNav = useCallback((kind: ChartNavCommand['kind'], delta?: number, ts?: number) => {
    setNavCommand({
      kind,
      ...(delta !== undefined ? { delta } : {}),
      ...(ts !== undefined ? { ts } : {}),
      nonce: Date.now() + Math.random(),
    });
  }, []);

  const handleCopySnapshotImage = useCallback(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>('.chart-pane-focused canvas') ?? document.querySelector<HTMLCanvasElement>('canvas');
    if (!canvas) return;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setNotice('Copied chart PNG image to clipboard.');
        return;
      }
    } catch {
      // Fallback below
    }
    handleTakeSnapshot();
  }, [handleTakeSnapshot]);

  const handleCopySnapshotSummary = useCallback(async () => {
    const last = visibleCandles[visibleCandles.length - 1];
    const priceStr = last ? formatScaledPrice(last.close, activeDataset?.priceScale ?? 2) : 'N/A';
    const summary = `Meridian Chart Snapshot — ${activeDataset?.symbol ?? 'NO_SYMBOL'} ${timeframe} (${activeDataset?.venue ?? 'local'}) Last: ${priceStr} UTC: ${new Date().toISOString()}`;
    try {
      await navigator.clipboard?.writeText(summary);
      setNotice(`Copied snapshot summary to clipboard: ${summary}`);
    } catch {
      setNotice(summary);
    }
  }, [visibleCandles, activeDataset, timeframe]);

  const handleToggleFlag = useCallback((symbol: string) => {
    const sym = symbol.toUpperCase();
    setFlaggedSymbols((prev) => {
      const next = new Set(prev);
      if (next.has(sym)) next.delete(sym);
      else next.add(sym);
      return next;
    });
  }, []);

  const handlePlacePaperOrder = useCallback((o: Omit<PaperOrder, 'id' | 'status' | 'createdAtUtc'>) => {
    const pct = checklistItems.length > 0 ? Math.round((checklistChecked.size / checklistItems.length) * 100) : 100;
    const order: PaperOrder = {
      ...o,
      checklistPct: o.checklistPct ?? pct,
      id: `po_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      status: o.type === 'market' ? 'filled' : 'working',
      createdAtUtc: Date.now(),
    };
    setPaperOrders((prev) => [order, ...prev]);
    setNotice(`Paper ${order.side.toUpperCase()} ${order.type} ${order.qty} ${order.symbol} @ ${formatScaledPrice(order.priceScaled, activeDataset?.priceScale ?? 2)} (${order.status}) — REPLAY SIM · Checklist ${order.checklistPct}%`);
  }, [activeDataset?.priceScale, checklistChecked, checklistItems]);

  const handleSwitchNamedWatchlist = useCallback((name: string) => {
    const items = namedWatchlists[name];
    if (!items) return;
    setActiveWatchlistName(name);
    setWatchlist(items);
    setNotice(`Switched watchlist to "${name}".`);
  }, [namedWatchlists]);

  const handleStepWatchlistSymbol = useCallback((dir: 1 | -1) => {
    if (watchlist.length === 0) return;
    const curIdx = watchlist.findIndex((w) => activeDataset && w.symbol === activeDataset.symbol && w.venue === activeDataset.venue);
    const nextIdx = (curIdx + dir + watchlist.length) % watchlist.length;
    const target = watchlist[nextIdx]!;
    const loaded = datasets.find((d) => d.symbol === target.symbol && d.venue === target.venue);
    if (loaded) {
      setActiveDatasetId(loaded.id);
      setNotice(`Watchlist → ${target.symbol} (${target.venue})`);
    } else {
      setNotice(`Watchlist → ${target.symbol} (${target.venue}) — click Fetch in Watchlist to load bars.`);
    }
  }, [watchlist, activeDataset, datasets]);

  const handleTabNew = useCallback(() => {
    const id = `tab_${Date.now()}`;
    const label = `Chart ${wsTabs.length + 1}`;
    setWsTabs((prev) => [...prev, { id, label, datasetId: activeDataset?.id ?? null, timeframe }]);
    setActiveTabId(id);
  }, [wsTabs.length, activeDataset?.id, timeframe]);

  const handleTabDuplicate = useCallback(() => {
    const cur = wsTabs.find((t) => t.id === activeTabId);
    const id = `tab_${Date.now()}`;
    const label = `${activeDataset?.symbol ?? cur?.label ?? 'Chart'} (${timeframe})`;
    setWsTabs((prev) => [...prev, { id, label, datasetId: activeDataset?.id ?? null, timeframe }]);
    setActiveTabId(id);
  }, [wsTabs, activeTabId, activeDataset, timeframe]);

  const handleTabClose = useCallback((id?: string) => {
    if (wsTabs.length <= 1) return;
    const targetId = id ?? activeTabId;
    const target = wsTabs.find((t) => t.id === targetId);
    if (!target) return;
    const rest = wsTabs.filter((t) => t.id !== targetId);
    setClosedTabs((prev) => [target, ...prev.slice(0, 9)]);
    setWsTabs(rest);
    if (activeTabId === targetId) setActiveTabId(rest[rest.length - 1]!.id);
  }, [wsTabs, activeTabId]);

  const handleTabReopen = useCallback(() => {
    if (closedTabs.length === 0) return;
    const [head, ...rest] = closedTabs;
    setClosedTabs(rest);
    setWsTabs((prev) => [...prev, head!]);
    setActiveTabId(head!.id);
  }, [closedTabs]);

  const handlePasteDrawing = useCallback(() => {
    if (!copiedDrawing) return;
    const stepMs = TIMEFRAME_MS[timeframe] ?? 60_000;
    const tick = Math.max(1, Math.round(10 ** Math.max(0, (activeDataset?.priceScale ?? 2) - 2)));
    const nextAnchors = copiedDrawing.anchors.map((a) => ({
      ...a,
      utc_ts: a.utc_ts + stepMs * 2,
      scaled_price: a.scaled_price + tick,
    }));
    const cloned = createDrawing({
      id: `dr_${Date.now()}_paste`,
      kind: copiedDrawing.kind,
      venue: activeDataset?.venue ?? copiedDrawing.venue,
      symbol: activeDataset?.symbol ?? copiedDrawing.symbol,
      anchors: nextAnchors,
      label: copiedDrawing.label ?? null,
    });
    const withStyle = { ...cloned, style_json: copiedDrawing.style_json };
    pushDrawingMutation([...drawings, withStyle]);
    setSelectedDrawingId(withStyle.id);
    setNotice('Pasted cloned drawing.');
  }, [copiedDrawing, timeframe, activeDataset, drawings, pushDrawingMutation]);

  const handleNudgeDrawing = useCallback((dxBars: number, dyTicks: number) => {
    if (!selectedDrawingId) return;
    const d = drawings.find((x) => x.id === selectedDrawingId);
    if (!d) return;
    if (d.locked) {
      setDrawingError('Drawing is locked — unlock before nudging.');
      return;
    }
    const stepMs = TIMEFRAME_MS[timeframe] ?? 60_000;
    const tick = Math.max(1, 10 ** Math.max(0, d.anchors[0]?.price_scale ?? 2) / 100);
    const nextAnchors = d.anchors.map((a) => ({
      ...a,
      utc_ts: Math.max(0, Math.round(a.utc_ts + dxBars * stepMs)),
      scaled_price: Math.round(a.scaled_price + dyTicks * tick),
    }));
    pushDrawingMutation(updateDrawingAnchors(drawings, d.id, nextAnchors));
  }, [selectedDrawingId, drawings, timeframe, pushDrawingMutation]);

  const handleRunShortcutCommand = useCallback((cmdId: string) => {
    switch (cmdId) {
      case 'nav_pan_left': emitNav('pan', -1); break;
      case 'nav_pan_right': emitNav('pan', 1); break;
      case 'nav_jump_left': emitNav('pan', -20); break;
      case 'nav_jump_right': emitNav('pan', 20); break;
      case 'nav_jump_first': emitNav('jump_edge', -1); break;
      case 'nav_jump_last': emitNav('jump_edge', 1); break;
      case 'nav_zoom_in': emitNav('zoom', 1); break;
      case 'nav_zoom_out': emitNav('zoom', -1); break;
      case 'nav_reset':
        setPriceScaleMode('linear');
        setPriceScaleInverted(false);
        emitNav('reset');
        break;
      case 'scale_invert': setPriceScaleInverted((v) => !v); break;
      case 'scale_log': setPriceScaleMode((m) => (m === 'log' ? 'linear' : 'log')); break;
      case 'scale_pct': setPriceScaleMode((m) => (m === 'percent' ? 'linear' : 'percent')); break;
      case 'layout_cycle_pane': {
        const cnt = paneCountForPreset(layoutPreset);
        if (cnt > 1) setFocusedPane((p) => (p + 1) % cnt);
        break;
      }
      case 'layout_max_pane': {
        const cnt = paneCountForPreset(layoutPreset);
        if (cnt > 1) setMaximizedPane((m) => (m === focusedPane ? null : focusedPane));
        break;
      }
      case 'toggle_fullscreen': handleToggleFullscreen(); break;
      case 'open_quick_search': setQuickSearchOpen(true); break;
      case 'open_symbol_search': setSymbolSearchQuery(''); break;
      case 'open_interval_jump': setIntervalJumpVal(''); break;
      case 'open_goto_date': setGotoDateOpen(true); break;
      case 'open_indicators': setSideTab('indicators'); break;
      case 'open_load_layout': setLoadLayoutOpen(true); break;
      case 'save_all': void saveController.saveNow('manual_ctrl_s'); break;
      case 'undo': handleUndo(); break;
      case 'redo': handleRedo(); break;
      case 'open_alert': {
        const last = visibleCandles[visibleCandles.length - 1];
        if (last && activeDataset) {
          setAlertPriceInput((last.close / 10 ** activeDataset.priceScale).toFixed(activeDataset.priceScale));
        }
        setSideTab('alerts');
        break;
      }
      case 'open_note': setSymbolNoteOpen(true); break;
      case 'snap_copy_summary': void handleCopySnapshotSummary(); break;
      case 'snap_copy_image': void handleCopySnapshotImage(); break;
      case 'snap_download': handleTakeSnapshot(); break;
      case 'tool_trendline': setActiveTool('trendline'); setPendingAnchors([]); break;
      case 'tool_horizontal_line': setActiveTool('horizontal_line'); setPendingAnchors([]); break;
      case 'tool_horizontal_ray': setActiveTool('horizontal_ray'); setPendingAnchors([]); break;
      case 'tool_vertical_line': setActiveTool('vertical_line'); setPendingAnchors([]); break;
      case 'tool_crossline': setActiveTool('crossline'); setPendingAnchors([]); break;
      case 'tool_fib_retracement': setActiveTool('fib_retracement'); setPendingAnchors([]); break;
      case 'tool_rectangle': setActiveTool('rectangle'); setPendingAnchors([]); break;
      case 'drawing_copy': {
        const d = drawings.find((x) => x.id === selectedDrawingId);
        if (d) { setCopiedDrawing(d); setNotice('Copied drawing (Ctrl+V to paste).'); }
        break;
      }
      case 'drawing_toggle_hide_all': setDrawingsHidden((v) => !v); break;
      case 'wl_toggle_flag':
        if (activeDataset) handleToggleFlag(activeDataset.symbol);
        break;
      case 'wl_add_current':
        if (activeDataset && !watchlist.some((w) => w.symbol === activeDataset.symbol && w.venue === activeDataset.venue)) {
          setWatchlist((prev) => [...prev, { venue: activeDataset.venue, symbol: activeDataset.symbol }]);
          setNotice(`Added ${activeDataset.symbol} to "${activeWatchlistName}" watchlist.`);
        }
        setSideTab('watchlist');
        break;
      case 'open_wl_picker': setWlPickerOpen(true); break;
      case 'wl_next_list': {
        const names = Object.keys(namedWatchlists);
        if (names.length > 1) {
          const i = names.indexOf(activeWatchlistName);
          handleSwitchNamedWatchlist(names[(i + 1) % names.length]!);
        }
        break;
      }
      case 'open_screener': setScreenerOpen(true); break;
      case 'replay_play_pause':
        if (replayEnabled && replayCtrlRef.current) {
          const cur = replayCtrlRef.current.getSnapshot(timeframe);
          if (cur.state === 'playing') replayCtrlRef.current.pause();
          else replayCtrlRef.current.play();
          setReplaySnap(replayCtrlRef.current.getSnapshot(timeframe));
        }
        break;
      case 'replay_step_fwd':
        if (replayEnabled && replayCtrlRef.current) {
          const next = replayCtrlRef.current.stepForward(timeframe);
          setReplaySnap(next);
          evaluateReplayAlerts(next);
          saveController.markDirty();
        }
        break;
      case 'order_market_buy':
      case 'order_market_sell': {
        const side = cmdId === 'order_market_buy' ? 'buy' : 'sell';
        const last = visibleCandles[visibleCandles.length - 1];
        if (oneClickTrading && last && activeDataset) {
          handlePlacePaperOrder({ symbol: activeDataset.symbol, side, type: 'market', priceScaled: last.close, slScaled: null, tpScaled: null, qty: 1 });
        } else {
          setOrderPresetSide(side);
          setOrderPresetType('market');
          setOrderPanelOpen(true);
        }
        break;
      }
      case 'order_limit_buy':
      case 'order_limit_sell':
        setOrderPresetSide(cmdId === 'order_limit_buy' ? 'buy' : 'sell');
        setOrderPresetType('limit');
        setOrderPanelOpen(true);
        break;
      case 'toggle_order_panel': setOrderPanelOpen((v) => !v); break;
      case 'toggle_dom_panel': setDomOpen((v) => !v); break;
      case 'dom_center': setDomCenterNonce((n) => n + 1); break;
      case 'toggle_pine_console':
        setPineOpen(true);
        setPineConsoleOpen((v) => !v);
        break;
      case 'tab_new': handleTabNew(); break;
      case 'tab_reopen': handleTabReopen(); break;
      case 'tab_duplicate': handleTabDuplicate(); break;
      case 'open_settings':
        chartSettingsSnapshotRef.current = chartSettings;
        setChartSettingsOpen(true);
        break;
      case 'open_hotkeys_help': setHotkeysHelpOpen(true); break;
    }
  }, [
    emitNav, layoutPreset, focusedPane, handleToggleFullscreen, saveController, handleUndo, handleRedo,
    visibleCandles, activeDataset, handleCopySnapshotSummary, handleCopySnapshotImage, handleTakeSnapshot,
    drawings, selectedDrawingId, handleToggleFlag, watchlist, activeWatchlistName, namedWatchlists,
    handleSwitchNamedWatchlist, replayEnabled, timeframe, evaluateReplayAlerts, oneClickTrading,
    handlePlacePaperOrder, handleTabNew, handleTabReopen, handleTabDuplicate, chartSettings,
  ]);

  // Global TradingView Keyboard Shortcuts Engine (all 7 categories)
  useEffect(() => {
    const anyModalOpen =
      quickSearchOpen || symbolSearchQuery !== null || intervalJumpVal !== null ||
      gotoDateOpen || symbolNoteOpen || loadLayoutOpen || wlPickerOpen ||
      screenerOpen || hotkeysHelpOpen || importOpen || chartSettingsOpen || themeStudioOpen ||
      Boolean(settingsDrawingId) || Boolean(editingIndicator);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Control' || e.key === 'Meta') setCtrlHeld(true);
      if (e.key === 'Shift') setShiftHeld(true);
      if (appMode !== 'chart') return;

      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      // Global shortcuts allowed even when focused inside inputs/editors
      if (e.key === 'F1' || (mod && e.shiftKey && k === 'p')) {
        e.preventDefault();
        setQuickSearchOpen(true);
        return;
      }
      if (mod && k === 'k') {
        e.preventDefault();
        setQuickSearchOpen(true);
        return;
      }
      if (mod && e.key === '`') {
        e.preventDefault();
        runShortcutRef.current('toggle_pine_console');
        return;
      }
      if (mod && e.key === ',') {
        e.preventDefault();
        runShortcutRef.current('open_settings');
        return;
      }

      if (e.key === 'Escape') {
        if (quickSearchOpen) { setQuickSearchOpen(false); return; }
        if (symbolSearchQuery !== null) { setSymbolSearchQuery(null); return; }
        if (intervalJumpVal !== null) { setIntervalJumpVal(null); return; }
        if (gotoDateOpen) { setGotoDateOpen(false); return; }
        if (symbolNoteOpen) { setSymbolNoteOpen(false); return; }
        if (loadLayoutOpen) { setLoadLayoutOpen(false); return; }
        if (wlPickerOpen) { setWlPickerOpen(false); return; }
        if (screenerOpen) { setScreenerOpen(false); return; }
        if (hotkeysHelpOpen) { setHotkeysHelpOpen(false); return; }
        if (orderPanelOpen) { setOrderPanelOpen(false); return; }
        if (domOpen) { setDomOpen(false); return; }
        setActiveTool('cursor');
        setPendingAnchors([]);
        setDrawingError(null);
        return;
      }

      if (inInput || anyModalOpen) return;

      // Tab / Shift+Tab cycles active pane in multi-chart layouts
      if (e.key === 'Tab') {
        const cnt = paneCountForPreset(layoutPreset);
        if (cnt > 1) {
          e.preventDefault();
          setFocusedPane((p) => (p + (e.shiftKey ? cnt - 1 : 1)) % cnt);
        }
        return;
      }

      // Desktop-like Workspace Tabs
      if (mod && !e.shiftKey && !e.altKey) {
        if (k === 't') { e.preventDefault(); handleTabNew(); return; }
        if (k === 'w') { e.preventDefault(); handleTabClose(); return; }
        if (k === 'u') { e.preventDefault(); handleTabDuplicate(); return; }
        if (/^[1-9]$/.test(e.key)) {
          e.preventDefault();
          const num = Number(e.key);
          const target = num === 9 ? wsTabs[wsTabs.length - 1] : wsTabs[num - 1];
          if (target) setActiveTabId(target.id);
          return;
        }
        if (k === 'z') { e.preventDefault(); handleUndo(); return; }
        if (k === 'y') { e.preventDefault(); handleRedo(); return; }
        if (k === 'c' && selectedDrawingId) { e.preventDefault(); runShortcutRef.current('drawing_copy'); return; }
        if (k === 'v' && copiedDrawing) { e.preventDefault(); handlePasteDrawing(); return; }
        if (e.key === 'ArrowLeft') { e.preventDefault(); emitNav('pan', -20); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); emitNav('pan', 20); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); emitNav('zoom', 1); return; }
        if (e.key === 'ArrowDown') { e.preventDefault(); emitNav('zoom', -1); return; }
      }

      if (mod && e.shiftKey && !e.altKey) {
        if (k === 'z') { e.preventDefault(); handleRedo(); return; }
        if (k === 's') { e.preventDefault(); void handleCopySnapshotImage(); return; }
        if (k === 't') { e.preventDefault(); handleTabReopen(); return; }
        if (k === 'e') { e.preventDefault(); setScreenerOpen(true); return; }
      }

      if (mod && e.altKey && !e.shiftKey) {
        if (k === 's') { e.preventDefault(); handleTakeSnapshot(); return; }
        if (k === 'h') { e.preventDefault(); setDrawingsHidden((v) => !v); return; }
        if (k === 'w') { e.preventDefault(); setWlPickerOpen(true); return; }
      }

      if (e.altKey && e.shiftKey && !mod) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); emitNav('jump_edge', -1); return; }
        if (e.key === 'ArrowRight') { e.preventDefault(); emitNav('jump_edge', 1); return; }
        if (k === 'r') { e.preventDefault(); setActiveTool('rectangle'); setPendingAnchors([]); return; }
        if (k === 'b') { e.preventDefault(); runShortcutRef.current('order_limit_buy'); return; }
        if (k === 's') { e.preventDefault(); runShortcutRef.current('order_limit_sell'); return; }
        if (k === 'c') { e.preventDefault(); setDomCenterNonce((n) => n + 1); return; }
      }

      if (e.altKey && !e.shiftKey && !mod) {
        if (e.key === 'Enter') {
          e.preventDefault();
          if (paneCountForPreset(layoutPreset) > 1) setMaximizedPane((m) => (m === focusedPane ? null : focusedPane));
          else if (activeDataset) handleToggleFlag(activeDataset.symbol);
          return;
        }
        if (k === 'g') { e.preventDefault(); setGotoDateOpen(true); return; }
        if (k === 'r') { e.preventDefault(); runShortcutRef.current('nav_reset'); return; }
        if (k === 'i') { e.preventDefault(); setPriceScaleInverted((v) => !v); return; }
        if (k === 'l') { e.preventDefault(); runShortcutRef.current('scale_log'); return; }
        if (k === 'p') { e.preventDefault(); runShortcutRef.current('scale_pct'); return; }
        if (k === 'a') { e.preventDefault(); runShortcutRef.current('open_alert'); return; }
        if (k === 'n') { e.preventDefault(); setSymbolNoteOpen(true); return; }
        if (k === 's') { e.preventDefault(); void handleCopySnapshotSummary(); return; }
        if (k === 't') { e.preventDefault(); setActiveTool('trendline'); setPendingAnchors([]); return; }
        if (k === 'h') { e.preventDefault(); setActiveTool('horizontal_line'); setPendingAnchors([]); return; }
        if (k === 'j') { e.preventDefault(); setActiveTool('horizontal_ray'); setPendingAnchors([]); return; }
        if (k === 'v') { e.preventDefault(); setActiveTool('vertical_line'); setPendingAnchors([]); return; }
        if (k === 'c') { e.preventDefault(); setActiveTool('crossline'); setPendingAnchors([]); return; }
        if (k === 'f') { e.preventDefault(); setActiveTool('fib_retracement'); setPendingAnchors([]); return; }
        if (k === 'w') { e.preventDefault(); runShortcutRef.current('wl_add_current'); return; }
      }

      if (e.shiftKey && !e.altKey && !mod) {
        if (k === 'f') { e.preventDefault(); handleToggleFullscreen(); return; }
        if (k === 'w') { e.preventDefault(); runShortcutRef.current('wl_next_list'); return; }
        if (k === 'b') { e.preventDefault(); runShortcutRef.current('order_market_buy'); return; }
        if (k === 's') { e.preventDefault(); runShortcutRef.current('order_market_sell'); return; }
        if (k === 't') { e.preventDefault(); setOrderPanelOpen((v) => !v); return; }
        if (k === 'd') { e.preventDefault(); setDomOpen((v) => !v); return; }
        if (e.key === 'ArrowDown' && replayEnabled) { e.preventDefault(); runShortcutRef.current('replay_play_pause'); return; }
        if (e.key === 'ArrowRight' && replayEnabled) { e.preventDefault(); runShortcutRef.current('replay_step_fwd'); return; }
        if (e.key === ' ') { e.preventDefault(); handleStepWatchlistSymbol(-1); return; }
        if (e.key === '?') { e.preventDefault(); setHotkeysHelpOpen(true); return; }
      }

      if (!mod && !e.altKey && !e.shiftKey) {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (selectedDrawingId) {
            const res = deleteDrawingSafe(drawings, selectedDrawingId);
            if (!res.deleted) setDrawingError(res.blockedReason);
            else {
              pushDrawingMutation(res.next);
              setSelectedDrawingId(null);
              setDrawingError(null);
            }
          }
          return;
        }
        if (e.key === ' ') {
          e.preventDefault();
          if (replayEnabled) runShortcutRef.current('replay_play_pause');
          else handleStepWatchlistSymbol(1);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          if (selectedDrawingId) handleNudgeDrawing(1, 0);
          else if (replayEnabled) runShortcutRef.current('replay_step_fwd');
          else emitNav('pan', 1);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          if (selectedDrawingId) handleNudgeDrawing(-1, 0);
          else if (replayEnabled && replayCtrlRef.current) {
            setReplaySnap(replayCtrlRef.current.stepBackward(timeframe));
            saveController.markDirty();
          } else emitNav('pan', -1);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (selectedDrawingId) handleNudgeDrawing(0, 1);
          else handleStepWatchlistSymbol(-1);
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (selectedDrawingId) handleNudgeDrawing(0, -1);
          else handleStepWatchlistSymbol(1);
          return;
        }
        if (e.key === '/') { e.preventDefault(); setSideTab('indicators'); return; }
        if (e.key === '.') { e.preventDefault(); setLoadLayoutOpen(true); return; }
        if (e.key === ',') { e.preventDefault(); setIntervalJumpVal(''); return; }
        if (e.key === '?') { e.preventDefault(); setHotkeysHelpOpen(true); return; }
        if (/^[0-9]$/.test(e.key)) { e.preventDefault(); setIntervalJumpVal(e.key); return; }
        if (/^[a-zA-Z]$/.test(e.key)) { e.preventDefault(); setSymbolSearchQuery(e.key.toUpperCase()); return; }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Control' || e.key === 'Meta') setCtrlHeld(false);
      if (e.key === 'Shift') setShiftHeld(false);
    };
    const onBlur = () => { setCtrlHeld(false); setShiftHeld(false); };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    appMode, quickSearchOpen, symbolSearchQuery, intervalJumpVal, gotoDateOpen, symbolNoteOpen,
    loadLayoutOpen, wlPickerOpen, screenerOpen, hotkeysHelpOpen, orderPanelOpen, domOpen,
    importOpen, chartSettingsOpen, themeStudioOpen, settingsDrawingId, editingIndicator,
    layoutPreset, focusedPane, activeDataset, wsTabs, selectedDrawingId, copiedDrawing,
    drawings, replayEnabled, timeframe, emitNav, handleTabNew,
    handleTabClose, handleTabDuplicate, handleTabReopen, handleUndo, handleRedo,
    handlePasteDrawing, handleCopySnapshotImage, handleCopySnapshotSummary, handleTakeSnapshot,
    handleToggleFlag, handleToggleFullscreen, handleStepWatchlistSymbol, handleNudgeDrawing,
    pushDrawingMutation, saveController,
  ]);

  const runShortcutRef = useRef(handleRunShortcutCommand);
  runShortcutRef.current = handleRunShortcutCommand;

  // Helper to compute plot lines for any built-in indicator or cloned instance
  const computeIndicatorPlots = useCallback(
    (key: string, baseName: string, c: IndicatorConfig): IndicatorPlotLine[] => {
      if (visibleCandles.length === 0) return [];
      const seriesFor = (src: PriceSource) => visibleCandles.map((bar) => bar[src]);
      const priceDivisor = 10 ** (activeDataset?.priceScale ?? 2);
      const scaleSeries = (arr: readonly (number | null)[]) => arr.map((v) => (v === null ? null : v / priceDivisor));
      const zOrder = indicatorZOrder[key] ?? 0;
      const tag = (plots: IndicatorPlotLine[]) => plots.map((p) => ({ ...p, id: `${key}_${p.id}`, zOrder }));

      switch (baseName) {
        case 'SMA': return tag([{ id: 'sma', title: `SMA ${c.length}`, color: c.color, width: c.width, values: calcSMA(seriesFor(c.source), c.length), pane: 'overlay' }]);
        case 'EMA': return tag([{ id: 'ema', title: `EMA ${c.length}`, color: c.color, width: c.width, values: calcEMA(seriesFor(c.source), c.length), pane: 'overlay' }]);
        case 'WMA': return tag([{ id: 'wma', title: `WMA ${c.length}`, color: c.color, width: c.width, values: calcWMA(seriesFor(c.source), c.length), pane: 'overlay' }]);
        case 'VWAP': return tag([{ id: 'vwap', title: 'VWAP', color: c.color, width: c.width, values: calcVWAP(visibleCandles), pane: 'overlay' }]);
        case 'Bollinger Bands': {
          const bb = calcBollingerBands(seriesFor(c.source), c.length, c.multiplier);
          return tag([
            { id: 'bb_u', title: 'BB Upper', color: c.color, width: c.width, values: bb.upper, pane: 'overlay' },
            { id: 'bb_m', title: 'BB Mid', color: '#94a3b8', width: 1, values: bb.middle, pane: 'overlay' },
            { id: 'bb_l', title: 'BB Lower', color: c.color, width: c.width, values: bb.lower, pane: 'overlay' },
          ]);
        }
        case 'Donchian': {
          const dc = calcDonchian(visibleCandles, c.length);
          return tag([
            { id: 'dc_u', title: `DC Upper (${c.length})`, color: c.color, width: c.width, values: dc.upper, pane: 'overlay' },
            { id: 'dc_l', title: 'DC Lower', color: c.color, width: c.width, values: dc.lower, pane: 'overlay' },
          ]);
        }
        case 'Supertrend': {
          const st = calcSupertrend(visibleCandles, c.length, c.multiplier);
          return tag([{ id: 'st', title: `Supertrend (${c.length},${c.multiplier})`, color: c.color, width: c.width, values: st.line, pane: 'overlay' }]);
        }
        case 'Ichimoku': {
          const ic = calcIchimoku(visibleCandles);
          return tag([
            { id: 'ic_t', title: 'Tenkan', color: c.color, width: c.width, values: ic.tenkan, pane: 'overlay' },
            { id: 'ic_k', title: 'Kijun', color: '#f43f5e', width: c.width, values: ic.kijun, pane: 'overlay' },
          ]);
        }
        case 'Standard Pivots': {
          const pv = calcStandardPivots(visibleCandles);
          return tag([
            { id: 'pv_p', title: 'Pivot P', color: c.color, width: c.width, values: pv.p, pane: 'overlay' },
            { id: 'pv_r1', title: 'R1', color: '#4ade80', width: 1, values: pv.r1, pane: 'overlay' },
            { id: 'pv_s1', title: 'S1', color: '#f87171', width: 1, values: pv.s1, pane: 'overlay' },
          ]);
        }
        case 'RSI': return tag([{ id: 'rsi', group: `${key}_rsi`, title: `RSI ${c.length}`, color: c.color, width: c.width, values: calcRSI(seriesFor(c.source), c.length), pane: 'oscillator', refLines: [30, 70] }]);
        case 'MACD': {
          const m = calcMACD(seriesFor(c.source), c.length, c.length2, Math.max(1, Math.round(c.multiplier)));
          return tag([
            { id: 'macd_h', group: `${key}_macd`, title: 'MACD Hist', color: '#26a69a', values: scaleSeries(m.histogram), pane: 'oscillator', kind: 'histogram', refLines: [0] },
            { id: 'macd_l', group: `${key}_macd`, title: `MACD (${c.length},${c.length2})`, color: c.color, width: c.width, values: scaleSeries(m.macdLine), pane: 'oscillator' },
            { id: 'macd_s', group: `${key}_macd`, title: 'Signal', color: '#f59e0b', width: 1.2, values: scaleSeries(m.signalLine), pane: 'oscillator' },
          ]);
        }
        case 'ATR': return tag([{ id: 'atr', group: `${key}_atr`, title: `ATR ${c.length}`, color: c.color, width: c.width, values: scaleSeries(calcATR(visibleCandles, c.length)), pane: 'oscillator' }]);
        case 'Stochastic': {
          const st = calcStochastic(visibleCandles, c.length, c.length2);
          return tag([
            { id: 'stoch_k', group: `${key}_stoch`, title: `Stoch %K (${c.length})`, color: c.color, width: c.width, values: st.k, pane: 'oscillator', refLines: [20, 80] },
            { id: 'stoch_d', group: `${key}_stoch`, title: 'Stoch %D', color: '#f59e0b', width: 1.2, values: st.d, pane: 'oscillator' },
          ]);
        }
        case 'ADX': return tag([{ id: 'adx', group: `${key}_adx`, title: `ADX ${c.length}`, color: c.color, width: c.width, values: calcADX(visibleCandles, c.length), pane: 'oscillator', refLines: [25] }]);
        default: return [];
      }
    },
    [visibleCandles, activeDataset?.priceScale, indicatorZOrder],
  );

  // Built-in indicators + cloned instances (including FULL oscillator sub-pane routing!)
  const indicatorPlots = useMemo<IndicatorPlotLine[]>(() => {
    if (visibleCandles.length === 0) return [];
    const getCfg = (key: string, baseName: string): IndicatorConfig => indicatorConfigs[key] ?? defaultIndicatorConfig(baseName);
    const out: IndicatorPlotLine[] = [];

    for (const name of BUILTIN_INDICATOR_NAMES) {
      if (name === 'Volume' || !enabledIndicators.has(name)) continue;
      const cfg = getCfg(name, name);
      if (!isIndicatorVisibleOnTimeframe(cfg, timeframe)) continue;
      out.push(...computeIndicatorPlots(name, name, cfg));
    }
    for (const cl of indicatorClones) {
      const cfg = getCfg(cl.key, cl.baseName);
      if (!isIndicatorVisibleOnTimeframe(cfg, timeframe)) continue;
      out.push(...computeIndicatorPlots(cl.key, cl.baseName, cfg));
    }

    const priceDivisor = 10 ** (activeDataset?.priceScale ?? 2);
    const scaleSeries = (arr: readonly (number | null)[]) => arr.map((v) => (v === null ? null : v / priceDivisor));

    if (pineResult && pineResult.plots.length > 0) {
      const pineCfg = indicatorConfigs['__pine_script__'];
      if (pineCfg === undefined || pineCfg.visible) {
        const zOrder = indicatorZOrder['__pine_script__'] ?? 0;
        for (const pl of pineResult.plots) {
          out.push({
            id: `pine_${pl.title}`,
            ...(pl.pane === 'oscillator' ? { group: `pine_${pl.title}` } : {}),
            title: pl.title,
            color: pl.color,
            values: pl.pane === 'oscillator' && pl.title.toLowerCase().includes('atr') ? scaleSeries(pl.values) : pl.values,
            pane: pl.pane,
            ...(pl.pane === 'oscillator' && pl.title.toLowerCase().includes('rsi') ? { refLines: [30, 70] } : {}),
            repaintRisk: !pineResult.audit.is_clean,
            zOrder,
          });
        }
      }
    }
    // Real tick-level CVD & Volume Delta sub-pane (CryptoHFTData is_buyer_maker)
    if (chartSettings.overlays.showCvdPane && activeDataset) {
      const flow = orderFlowBySymbol[`${activeDataset.venue}:${activeDataset.symbol}`] ?? [];
      if (flow.length > 0) {
        const byTs = new Map(flow.map((f) => [f.utcTs, f]));
        out.push({
          id: 'orderflow_delta',
          group: 'orderflow_cvd',
          title: 'Delta',
          color: '#10b981',
          kind: 'histogram',
          values: visibleCandles.map((c) => byTs.get(c.open_time_utc)?.delta ?? null),
          pane: 'oscillator',
          refLines: [0],
        });
        out.push({
          id: 'orderflow_cvd',
          group: 'orderflow_cvd',
          title: 'CVD',
          color: '#3b82f6',
          values: visibleCandles.map((c) => byTs.get(c.open_time_utc)?.cvd ?? null),
          pane: 'oscillator',
        });
      }
    }

    // Real CryptoHFTData Derivatives sub-pane (Funding % or Open Interest)
    if (chartSettings.overlays.showDerivativesPane && derivativesPoints.length > 0) {
      const vals = visibleCandles.map((c) => {
        let best: number | null = null;
        for (const p of derivativesPoints) {
          if (p.utcTs <= c.open_time_utc) best = p.value;
          else break;
        }
        return best;
      });
      out.push({
        id: 'derivatives_series',
        group: 'derivatives_sub',
        title: derivativesPoints[0]?.label ?? 'Derivatives',
        color: '#a855f7',
        values: vals,
        pane: 'oscillator',
      });
    }

    // Rolling Pearson Correlation (-1 to +1) sub-pane against loaded comparison symbol
    if (chartSettings.overlays.showCorrelationPane && compDataset && compDataset.importResult.candles.length > 0) {
      const corrVals = computeRollingCorrelation(visibleCandles, compDataset.importResult.candles, 20);
      if (corrVals.some((v) => v !== null)) {
        out.push({
          id: 'correlation_pearson',
          group: 'correlation_sub',
          title: `Corr(${compDataset.symbol})`,
          color: '#f59e0b',
          values: corrVals,
          pane: 'oscillator',
          refLines: [-0.5, 0, 0.5],
        });
      }
    }

    return out;
  }, [
    visibleCandles,
    enabledIndicators,
    indicatorClones,
    indicatorConfigs,
    indicatorZOrder,
    computeIndicatorPlots,
    timeframe,
    pineResult,
    activeDataset,
    chartSettings.overlays.showCvdPane,
    chartSettings.overlays.showDerivativesPane,
    chartSettings.overlays.showCorrelationPane,
    orderFlowBySymbol,
    derivativesPoints,
    compDataset,
  ]);

  const indicatorLegendItems = useMemo<IndicatorLegendItem[]>(() => {
    const items: IndicatorLegendItem[] = [];
    const scale = activeDataset?.priceScale ?? 2;
    const isSubName = (n: string) => (['RSI', 'MACD', 'ATR', 'Stochastic', 'ADX'] as const).includes(n as 'RSI');
    const formatLatest = (vals: readonly (number | null)[] | undefined, isSub: boolean): string | null => {
      if (!vals || vals.length === 0) return null;
      for (let i = vals.length - 1; i >= 0; i--) {
        const v = vals[i];
        if (v !== null && v !== undefined && Number.isFinite(v)) {
          return isSub ? v.toFixed(2) : formatScaledPrice(Math.round(v), scale);
        }
      }
      return null;
    };
    const inputsLabel = (baseName: string, c: IndicatorConfig): string => {
      if (baseName === 'VWAP' || baseName === 'Ichimoku' || baseName === 'Standard Pivots') return '';
      if (baseName === 'MACD') return `(${c.length}, ${c.length2}, ${Math.round(c.multiplier)})`;
      if (baseName === 'Bollinger Bands' || baseName === 'Supertrend') return `(${c.length}, ${c.multiplier})`;
      if (baseName === 'Stochastic') return `(${c.length}, ${c.length2})`;
      return `(${c.length}, ${c.source})`;
    };

    const pushEntry = (key: string, baseName: string) => {
      const cfg = indicatorConfigs[key] ?? defaultIndicatorConfig(baseName);
      const isSub = isSubName(baseName);
      const plots = computeIndicatorPlots(key, baseName, cfg);
      const firstVals = plots[0]?.values;
      items.push({
        key,
        baseName,
        title: key === baseName ? baseName : `${baseName} (Copy)`,
        inputsText: inputsLabel(baseName, cfg),
        color: cfg.color,
        visible: cfg.visible && !indicatorsHidden,
        pane: isSub ? 'oscillator' : 'overlay',
        latestValue: formatLatest(firstVals, isSub),
        zOrder: indicatorZOrder[key] ?? 0,
      });
    };

    for (const name of BUILTIN_INDICATOR_NAMES) {
      if (name === 'Volume' || !enabledIndicators.has(name)) continue;
      pushEntry(name, name);
    }
    for (const cl of indicatorClones) {
      pushEntry(cl.key, cl.baseName);
    }
    if (pineResult && pineResult.plots.length > 0) {
      const pineCfg = indicatorConfigs['__pine_script__'];
      items.push({
        key: '__pine_script__',
        baseName: 'Pine Script',
        title: pineResult.scriptName,
        inputsText: '(Pine)',
        color: pineResult.plots[0]!.color,
        visible: (pineCfg?.visible ?? true) && !indicatorsHidden,
        pane: pineResult.plots[0]!.pane,
        latestValue: formatLatest(pineResult.plots[0]!.values, pineResult.plots[0]!.pane === 'oscillator'),
        repaintRisk: !pineResult.audit.is_clean,
        isScript: true,
        zOrder: indicatorZOrder['__pine_script__'] ?? 0,
      });
    }
    return items.sort((a, b) => a.zOrder - b.zOrder);
  }, [
    activeDataset?.priceScale,
    enabledIndicators,
    indicatorClones,
    indicatorConfigs,
    indicatorZOrder,
    indicatorsHidden,
    computeIndicatorPlots,
    pineResult,
  ]);

  const indicatorLegendProps: IndicatorLegendBarProps = {
    items: indicatorLegendItems,
    collapsed: indicatorLegendCollapsed,
    onToggleCollapse: () => setIndicatorLegendCollapsed((v) => !v),
    onToggleVisible: (key) => {
      const baseName = indicatorClones.find((c) => c.key === key)?.baseName ?? key;
      setIndicatorConfigs((prev) => {
        const cur = prev[key] ?? defaultIndicatorConfig(baseName);
        return { ...prev, [key]: { ...cur, visible: !cur.visible } };
      });
      saveController.markDirty();
    },
    onOpenSettings: (key) => {
      if (key === '__pine_script__') {
        setPineOpen(true);
        return;
      }
      setEditingIndicator(key);
    },
    onOpenSource: (key) => {
      setPineOpen(true);
      if (key !== '__pine_script__') {
        const baseName = indicatorClones.find((c) => c.key === key)?.baseName ?? key;
        const cfg = indicatorConfigs[key] ?? defaultIndicatorConfig(baseName);
        setNotice(`Opened script editor for ${baseName} (${cfg.length}, ${cfg.source}).`);
      }
    },
    onRemove: (key) => {
      if (key === '__pine_script__') {
        setPineSource('// Cleared script\nindicator("Empty")');
        setPineCompileCount((c) => c + 1);
      } else if (indicatorClones.some((c) => c.key === key)) {
        setIndicatorClones((prev) => prev.filter((c) => c.key !== key));
      } else {
        setEnabledIndicators((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
      saveController.markDirty();
    },
    onBringToFront: (key) => {
      const maxZ = Math.max(0, ...Object.values(indicatorZOrder));
      setIndicatorZOrder((prev) => ({ ...prev, [key]: maxZ + 1 }));
      setNotice(`Moved indicator ${key} to front.`);
    },
    onSendToBack: (key) => {
      const minZ = Math.min(0, ...Object.values(indicatorZOrder));
      setIndicatorZOrder((prev) => ({ ...prev, [key]: minZ - 1 }));
      setNotice(`Sent indicator ${key} to back.`);
    },
    onClone: (key) => {
      if (key === '__pine_script__') {
        setNotice('Edit the Pine script directly to add another plot series.');
        setPineOpen(true);
        return;
      }
      const baseName = indicatorClones.find((c) => c.key === key)?.baseName ?? key;
      const srcCfg = indicatorConfigs[key] ?? defaultIndicatorConfig(baseName);
      const cloneKey = `${baseName}_copy_${Date.now().toString(36).slice(-4)}`;
      setIndicatorClones((prev) => [...prev, { key: cloneKey, baseName }]);
      setIndicatorConfigs((prev) => ({
        ...prev,
        [cloneKey]: { ...srcCfg, color: srcCfg.color === '#2962ff' ? '#f59e0b' : '#2962ff' },
      }));
      setNotice(`Cloned ${baseName} as independent instance.`);
      saveController.markDirty();
    },
    onAddAlert: (key) => {
      if (!activeDataset) return;
      const item = indicatorLegendItems.find((i) => i.key === key);
      const numVal = item?.latestValue ? Number(item.latestValue.replace(/[^0-9.-]/g, '')) : NaN;
      const fallback = visibleCandles[visibleCandles.length - 1]?.close ?? 0;
      const scaled = Number.isFinite(numVal) && item?.pane === 'overlay'
        ? Math.round(numVal * 10 ** activeDataset.priceScale)
        : fallback;
      setAlertRules((prev) => [
        ...prev,
        {
          id: `al_ind_${Date.now()}`,
          venue: activeDataset.venue,
          symbol: activeDataset.symbol,
          timeframe,
          source_kind: 'indicator',
          condition: 'cross_any',
          threshold_scaled: scaled,
          price_scale: activeDataset.priceScale,
          frequency: 'once_per_bar',
          enabled: true,
          message: `${activeDataset.symbol} ${item?.title ?? key} cross ${formatScaledPrice(scaled, activeDataset.priceScale)}`,
        },
      ]);
      setSideTab('alerts');
      saveController.markDirty();
      setNotice(`Added indicator alert for ${item?.title ?? key}.`);
    },
    onExportCsv: (key) => {
      if (!activeDataset || visibleCandles.length === 0) return;
      const baseName = indicatorClones.find((c) => c.key === key)?.baseName ?? key;
      const plots =
        key === '__pine_script__'
          ? (pineResult?.plots ?? []).map((p) => ({ title: p.title, values: p.values }))
          : computeIndicatorPlots(key, baseName, indicatorConfigs[key] ?? defaultIndicatorConfig(baseName));
      if (plots.length === 0) return;
      const header = ['utc_time', 'symbol', ...plots.map((p) => `"${p.title.replace(/"/g, '""')}"`)].join(',');
      const lines = visibleCandles.map((bar, idx) =>
        [
          new Date(bar.open_time_utc).toISOString(),
          activeDataset.symbol,
          ...plots.map((p) => (p.values[idx] !== null && p.values[idx] !== undefined ? String(p.values[idx]) : '')),
        ].join(','),
      );
      const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${activeDataset.symbol}_${key.replace(/[^A-Za-z0-9_-]/g, '_')}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Exported ${lines.length} rows of ${baseName} data to CSV.`);
    },
  };

  const handleToggleReplay = () => {
    if (!activeDataset) return;
    if (replayEnabled) {
      replayCtrlRef.current?.pause();
      setReplayEnabled(false);
      return;
    }
    const cal = calendarForSymbol(activeDataset.symbol);
    const ctrl = new ReplayController({
      sessionId: `rep_${activeDataset.symbol}_${Date.now()}`,
      baseCandles: activeDataset.importResult.candles,
      calendar: cal,
      costs,
      startIndex: Math.max(0, Math.floor(activeDataset.importResult.candles.length * 0.45)),
    });
    // Automatically resume matching saved Replay checkpoint if available!
    const cp = pendingReplayCheckpointRef.current;
    if (cp && cp.symbol === activeDataset.symbol && cp.venue === activeDataset.venue) {
      ctrl.restoreCheckpoint(cp);
      pendingReplayCheckpointRef.current = null;
      setNotice(`Resumed saved Replay checkpoint for ${cp.symbol} (${cp.bookmarks.length} bookmarks, ${cp.trades.length} trades).`);
    }
    replayCtrlRef.current = ctrl;
    setReplaySnap(ctrl.getSnapshot(timeframe));
    setReplayEnabled(true);
    saveController.markDirty();
  };

  const ingestCsvText = useCallback(
    (
      text: string,
      opts: {
        venue: string;
        symbol: string;
        timeframe: Timeframe;
        priceBasis: PriceBasis;
        minScale?: number;
        sourceLabel: string;
        skipDirty?: boolean;
      },
    ): boolean => {
      const detectedScale = detectDecimalScale(text);
      const effectiveScale = Math.max(opts.minScale ?? 0, detectedScale);
      const volScale = detectVolumeScale(text);
      const cleanVenue = opts.venue.trim();
      const cleanSymbol = opts.symbol.trim().toUpperCase();
      const cal = calendarForSymbol(cleanSymbol);

      const res = parseOhlcvCsv(text, {
        venue: cleanVenue,
        symbol: cleanSymbol,
        timeframe: opts.timeframe,
        priceBasis: opts.priceBasis,
        priceScale: effectiveScale,
        volumeScale: volScale,
        calendar: cal,
      });
      if (res.candles.length === 0) {
        setImpError(`No valid OHLC rows accepted (${res.rejectedRows.length} rejected). Format: time,open,high,low,close[,volume].`);
        setImpRejectSample(res.rejectedRows.slice(0, 5).map((r) => `Line ${r.lineNumber}: ${r.reason}`));
        return false;
      }
      const id = `${cleanVenue}_${cleanSymbol}_${opts.timeframe}`;
      const ds: LoadedDataset = {
        id,
        venue: cleanVenue,
        symbol: cleanSymbol,
        baseTimeframe: opts.timeframe,
        priceBasis: opts.priceBasis,
        priceScale: effectiveScale,
        importResult: res,
      };
      setDatasets((prev) => [...prev.filter((d) => d.id !== id), ds]);
      setActiveDatasetId(id);
      setTimeframe(opts.timeframe);
      setReplayEnabled(false);
      replayCtrlRef.current = null;
      setReplaySnap(null);
      if (!opts.skipDirty) {
        setPendingAnchors([]);
        setSelectedDrawingId(null);
        setPriceScaleInverted(false);
        emitNav('reset');
      }
      if (!watchlist.some((w) => w.symbol === ds.symbol && w.venue === ds.venue)) {
        setWatchlist((prev) => [...prev, { venue: ds.venue, symbol: ds.symbol }]);
      }
      setNotice(
        `Loaded ${res.candles.length} verified bars for ${ds.symbol} from ${opts.sourceLabel} (scale=${effectiveScale}${res.rejectedRows.length > 0 ? `, ${res.rejectedRows.length} quarantined — see Data tab` : ''}).`,
      );
      if (!opts.skipDirty) saveController.markDirty();
      return true;
    },
    [watchlist, saveController, emitNav],
  );

  const handleCsvFile = async (file: File) => {
    setImpError(null);
    setImpRejectSample([]);
    const text = await file.text();
    const ok = ingestCsvText(text, {
      venue: impVenue,
      symbol: impSymbol,
      timeframe: impTf,
      priceBasis: impBasis,
      minScale: impScale,
      sourceLabel: `CSV (${file.name})`,
    });
    if (ok) setImportOpen(false);
  };

  const handleDirectFetch = async (opts: {
    provider: DirectProviderId;
    symbol: string;
    timeframe: Timeframe;
    basis: PriceBasis;
    limit?: number;
    exchange?: string;
    hours?: number;
    skipDirty?: boolean;
  }) => {
    const prov = opts.provider;
    const sym = opts.symbol.trim().toUpperCase();
    const tf = opts.timeframe;
    const basis = opts.basis;
    const keyTag = `${prov}:${sym}`;

    const mySeq = ++latestReqSeqRef.current;
    setFetchError(null);
    setFetchingKey(keyTag);
    try {
      const resp = await fetchCandlesDirect({
        provider: prov,
        symbol: sym,
        timeframe: tf,
        basis,
        ...(prov === 'cryptohftdata'
          ? {
              exchange: opts.exchange ?? 'binance_spot',
              hours: opts.hours ?? 2,
            }
          : prov === 'dukascopy'
            ? {}
            : { limit: opts.limit ?? 300 }),
      });
      if (mySeq !== latestReqSeqRef.current) return;
      const minScale = resp.priceScale ?? (prov === 'dukascopy' ? dukascopyScaleForSymbol(resp.symbol) : 2);
      const sourceLabel =
        prov === 'cryptohftdata'
          ? `cryptohftdata (${resp.exchange ?? opts.exchange ?? 'binance_spot'}, ${resp.tradeCount?.toLocaleString() ?? '?'} ticks)`
          : `${resp.venue} direct API`;
      const ok = ingestCsvText(resp.csv, {
        venue: resp.venue,
        symbol: resp.symbol,
        timeframe: resp.timeframe,
        priceBasis: resp.basis,
        minScale,
        sourceLabel,
        ...(opts.skipDirty !== undefined ? { skipDirty: opts.skipDirty } : {}),
      });
      if (!ok) {
        setFetchError('Upstream returned data that failed OHLC validation (zero invented prices).');
        return;
      }
      if (resp.orderFlow && resp.orderFlow.length > 0) {
        setOrderFlowBySymbol((prev) => ({
          ...prev,
          [`${resp.venue}:${resp.symbol}`]: resp.orderFlow!,
        }));
      }
      void putCachedDataset({
        key: `${resp.venue}:${resp.symbol}:${resp.timeframe}:${resp.basis}`,
        venue: resp.venue,
        symbol: resp.symbol,
        timeframe: resp.timeframe,
        basis: resp.basis,
        priceScale: minScale,
        barCount: resp.rowCount,
        savedAtUtc: Date.now(),
        csvText: resp.csv,
      }).then(() => listCachedDatasets().then(setCachedDatasetsList));
      if (resp.skippedDays.length > 0) {
        setNotice(`Loaded ${resp.rowCount} bars from ${sourceLabel}; missing/skipped UTC slots: ${resp.skippedDays.join(', ')}`);
      }
    } catch (err) {
      if (mySeq !== latestReqSeqRef.current) return;
      const msg = err instanceof Error ? err.message : String(err);
      setFetchError(msg);
      setNotice(`Live data error (${sym}): ${msg}`);
    } finally {
      if (mySeq === latestReqSeqRef.current) {
        setFetchingKey(null);
      }
    }
  };
  handleDirectFetchRef.current = handleDirectFetch;

  const handleSwitchTimeframe = (nextTf: Timeframe) => {
    setTimeframe(nextTf);
    if (replayCtrlRef.current && replayEnabled) {
      setReplaySnap(replayCtrlRef.current.getSnapshot(nextTf));
      return;
    }
    if (!activeDataset) return;
    if (activeDataset.baseTimeframe === nextTf) return;
    const cached = datasets.find(
      (d) => d.venue === activeDataset.venue && d.symbol === activeDataset.symbol && d.baseTimeframe === nextTf,
    );
    if (cached) {
      setActiveDatasetId(cached.id);
      emitNav('reset');
      return;
    }
    if (activeDataset.venue === 'twelvedata' || activeDataset.venue === 'binance_spot') {
      void handleDirectFetch({
        provider: activeDataset.venue,
        symbol: activeDataset.symbol,
        timeframe: nextTf,
        basis: activeDataset.priceBasis,
        limit: 300,
      });
    }
  };

  const handleSelectTool = (id: DrawingKind | CursorModeId) => {
    setPendingAnchors([]);
    if (isCursorModeId(id)) {
      setCursorMode(id);
      setActiveTool('cursor');
    } else {
      setActiveTool(id);
    }
  };

  const handlePlaceAnchor = (anchor: CoordinateAnchor, tool: DrawingKind) => {
    if (!activeDataset) return;
    const def = getToolEntry(tool);
    const needed = def?.clicks ?? 2;
    const nextAnchors = [...pendingAnchors, anchor];
    if (nextAnchors.length < needed) {
      setPendingAnchors(nextAnchors);
      return;
    }
    const baseStyle = drawingTemplates.defaultsByKind[tool] ?? defaultStyleForKind(tool, theme);
    const d = createDrawing({
      id: `dr_${Date.now()}`,
      kind: tool,
      venue: activeDataset.venue,
      symbol: activeDataset.symbol,
      anchors: nextAnchors,
      style: baseStyle,
      label: tool === 'text_callout' || tool === 'note' || tool === 'anchored_text' ? (noteInput.trim() || baseStyle.text.text || 'Setup note') : null,
      zIndex: drawings.length,
    });
    const finalD: DrawingObject = syncDrawings ? { ...d, sync_across_layout: true } : d;
    pushDrawingMutation([...drawings, finalD]);
    setSelectedDrawingId(finalD.id);
    setPendingAnchors([]);
    if (!stayInDrawingMode) setActiveTool('cursor');
  };

  const handleCommitBrush = (anchors: CoordinateAnchor[]) => {
    if (!activeDataset || anchors.length < 2) return;
    const kind: DrawingKind = activeTool === 'highlighter' ? 'highlighter' : 'brush';
    const baseStyle = drawingTemplates.defaultsByKind[kind] ?? defaultStyleForKind(kind, theme);
    const d = createDrawing({
      id: `dr_${Date.now()}`,
      kind,
      venue: activeDataset.venue,
      symbol: activeDataset.symbol,
      anchors,
      style: kind === 'highlighter' ? { ...baseStyle, color: '#facc15', width: 2 } : baseStyle,
      zIndex: drawings.length,
    });
    const finalD: DrawingObject = syncDrawings ? { ...d, sync_across_layout: true } : d;
    pushDrawingMutation([...drawings, finalD]);
    setSelectedDrawingId(finalD.id);
    if (!stayInDrawingMode) setActiveTool('cursor');
  };

  const handleSaveDrawingTemplate = (kind: DrawingKind, name: string, style: DrawingStyleConfig) => {
    setDrawingTemplates((prev) => ({
      ...prev,
      templates: [
        ...prev.templates.filter((t) => !(t.kind === kind && t.name.toLowerCase() === name.toLowerCase())),
        { id: `tpl_${Date.now()}`, name, kind, style, isDefault: false },
      ],
    }));
    saveController.markDirty();
    setNotice(`Saved template "${name}" for ${kindDisplayName(kind)}. Press Ctrl+S to persist.`);
  };

  const handleSetDefaultDrawingTemplate = (kind: DrawingKind, style: DrawingStyleConfig) => {
    setDrawingTemplates((prev) => ({
      templates: prev.templates.map((t) => (t.kind === kind ? { ...t, isDefault: false } : t)),
      defaultsByKind: { ...prev.defaultsByKind, [kind]: style },
    }));
    saveController.markDirty();
    setNotice(`Set current style as default for future ${kindDisplayName(kind)} drawings.`);
  };

  const handleAttachDrawingAlert = (drawing: DrawingObject) => {
    if (!activeDataset || drawing.anchors.length === 0) return;
    const thresholdScaled = drawing.anchors[0]!.scaled_price;
    const priceLabel = formatScaledPrice(thresholdScaled, activeDataset.priceScale);
    setAlertRules((prev) => [
      ...prev,
      {
        id: `al_${Date.now()}`,
        venue: drawing.venue,
        symbol: drawing.symbol,
        timeframe,
        source_kind: 'drawing',
        condition: 'cross_any',
        threshold_scaled: thresholdScaled,
        price_scale: activeDataset.priceScale,
        frequency: 'once_per_bar',
        enabled: true,
        message: `${drawing.symbol} crossed ${drawing.label ?? kindDisplayName(drawing.kind)} @ ${priceLabel}`,
      },
    ]);
    saveController.markDirty();
    setSideTab('alerts');
    setNotice(`Attached price-crossing alert to ${drawing.label ?? kindDisplayName(drawing.kind)} @ ${priceLabel}.`);
  };

  const handleOpenDrawingSettings = (id: string) => {
    settingsSnapshotRef.current = drawings.map((d) => ({ ...d }));
    setSelectedDrawingId(id);
    setSettingsDrawingId(id);
  };

  const handleCancelDrawingSettings = () => {
    if (settingsSnapshotRef.current) {
      setDrawings(settingsSnapshotRef.current);
      settingsSnapshotRef.current = null;
    }
    setSettingsDrawingId(null);
  };

  const handleCommitDrawingSettings = () => {
    if (settingsSnapshotRef.current) {
      setUndoStack((prev) => [...prev.slice(-29), settingsSnapshotRef.current!]);
      setRedoStack([]);
      settingsSnapshotRef.current = null;
      saveController.markDirty();
    }
    setSettingsDrawingId(null);
  };

  const selectedDrawing = useMemo(
    () => drawings.find((d) => d.id === selectedDrawingId) ?? null,
    [drawings, selectedDrawingId],
  );
  const settingsDrawing = useMemo(
    () => drawings.find((d) => d.id === settingsDrawingId) ?? null,
    [drawings, settingsDrawingId],
  );

  const handleApplyThemePreset = useCallback(
    (preset: ChartThemePreset) => {
      setTheme(preset.isLight ? 'light' : 'dark');
      setChartSettings((cur) => applyThemeToChartSettings(preset, cur));
      applyThemeCssVars(preset);
      saveController.markDirty();
    },
    [saveController],
  );

  // Layer A (Platform Theme) is decoupled from custom Layer B (Chart Theme) overrides!
  const handleToggleTheme = useCallback(() => {
    clearThemeCssVars();
    setThemeStore((prev) => (prev.activeThemeId ? { ...prev, activeThemeId: null } : prev));
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      const newDef = defaultChartSettings(next);
      setChartSettings((cur) => ({
        ...cur,
        symbol: {
          ...cur.symbol,
          bodyUp: newDef.symbol.bodyUp,
          borderUp: newDef.symbol.borderUp,
          wickUp: newDef.symbol.wickUp,
          bodyDown: newDef.symbol.bodyDown,
          borderDown: newDef.symbol.borderDown,
          wickDown: newDef.symbol.wickDown,
          lineColor: newDef.symbol.lineColor,
        },
        canvas: {
          ...cur.canvas,
          bgColor1: newDef.canvas.bgColor1,
          bgColor2: newDef.canvas.bgColor2,
          gridMode: newDef.canvas.gridMode,
          gridColor: newDef.canvas.gridColor,
          crosshairColor: newDef.canvas.crosshairColor,
          axisBorderColor: newDef.canvas.axisBorderColor,
        },
      }));
      return next;
    });
    saveController.markDirty();
  }, [saveController]);

  const handleOpenChartSettings = useCallback(() => {
    chartSettingsSnapshotRef.current = chartSettings;
    setChartSettingsOpen(true);
  }, [chartSettings]);

  const handleCancelChartSettings = useCallback(() => {
    if (chartSettingsSnapshotRef.current) {
      setChartSettings(chartSettingsSnapshotRef.current);
      chartSettingsSnapshotRef.current = null;
    }
    setChartSettingsOpen(false);
  }, []);

  const handleCommitChartSettings = useCallback(() => {
    chartSettingsSnapshotRef.current = null;
    setChartSettingsOpen(false);
    saveController.markDirty();
  }, [saveController]);

  const handleSaveChartTemplate = useCallback(
    (name: string, next: ChartSettings) => {
      setChartTemplates((prev) => ({
        templates: [
          ...prev.templates.filter((t) => t.name.toLowerCase() !== name.toLowerCase()),
          { id: `ctpl_${Date.now()}`, name, settings: next },
        ],
      }));
      saveController.markDirty();
      setNotice(`Saved chart template "${name}". Press Ctrl+S to persist.`);
    },
    [saveController],
  );

  const chartAlertLines = useMemo(
    () =>
      alertRules
        .filter((r) => r.enabled && activeDataset && r.symbol === activeDataset.symbol)
        .map((r) => ({ id: r.id, threshold_scaled: r.threshold_scaled, label: r.message })),
    [alertRules, activeDataset],
  );

  // Live Real-Time Streaming (Binance Spot public WebSocket — zero API key required; honest LIVE/STALE/RECONNECTING status!)
  useEffect(() => {
    if (!chartSettings.overlays.liveStreamingEnabled || replayEnabled || !activeDataset || activeDataset.venue !== 'binance_spot') {
      setLiveStreamState('OFF');
      return;
    }
    const targetId = activeDataset.id;
    const scale = activeDataset.priceScale;
    const scaleMul = 10 ** scale;
    const stop = connectBinanceKlineStream({
      symbol: activeDataset.symbol,
      timeframe: activeDataset.baseTimeframe,
      onState: setLiveStreamState,
      onCandle: (bar) => {
        setDatasets((prev) =>
          prev.map((ds) => {
            if (ds.id !== targetId) return ds;
            const list = ds.importResult.candles;
            const nextBar = {
              venue: ds.venue,
              symbol: ds.symbol,
              timeframe: ds.baseTimeframe,
              open_time_utc: bar.openTimeUtc,
              close_time_utc: bar.closeTimeUtc > bar.openTimeUtc ? bar.closeTimeUtc : bar.openTimeUtc + 60_000,
              price_basis: ds.priceBasis,
              price_scale: ds.priceScale,
              open: Math.round(bar.open * scaleMul),
              high: Math.round(bar.high * scaleMul),
              low: Math.round(bar.low * scaleMul),
              close: Math.round(bar.close * scaleMul),
              volume: Math.round(bar.volume),
              volume_status: 'reported' as const,
              is_closed: bar.isClosed,
              quality_flag: bar.isClosed ? ('verified' as const) : ('partial_bar' as const),
              source_batch_id: 'binance_ws_live',
              ingested_at_utc: Date.now(),
            };
            const last = list[list.length - 1];
            const nextCandles =
              last && last.open_time_utc === nextBar.open_time_utc
                ? [...list.slice(0, -1), nextBar]
                : [...list, nextBar];
            return { ...ds, importResult: { ...ds.importResult, candles: nextCandles } };
          }),
        );
      },
    });
    return stop;
  }, [chartSettings.overlays.liveStreamingEnabled, replayEnabled, activeDataset?.id, activeDataset?.venue, activeDataset?.symbol, activeDataset?.baseTimeframe, activeDataset?.priceScale]);

  const paperOrderLines = useMemo((): ChartPaperOrderLine[] => {
    if (!activeDataset) return [];
    const lines: ChartPaperOrderLine[] = [];
    for (const o of paperOrders) {
      if (o.symbol !== activeDataset.symbol) continue;
      lines.push({
        orderId: o.id,
        field: 'entry',
        priceScaled: o.priceScaled,
        label: `${o.side.toUpperCase()} ${o.status === 'working' ? o.type.toUpperCase() : 'ENTRY'}`,
        color: o.side === 'buy' ? '#089981' : '#f23645',
      });
      if (o.slScaled !== null) lines.push({ orderId: o.id, field: 'sl', priceScaled: o.slScaled, label: 'SL', color: '#ef4444' });
      if (o.tpScaled !== null && !o.tp1Hit) lines.push({ orderId: o.id, field: 'tp', priceScaled: o.tpScaled, label: o.tp2Scaled ? 'TP1' : 'TP', color: '#10b981' });
      if (o.tp2Scaled && !o.tp2Hit) lines.push({ orderId: o.id, field: 'tp2', priceScaled: o.tp2Scaled, label: 'TP2', color: '#059669' });
      if (o.tp3Scaled) lines.push({ orderId: o.id, field: 'tp3', priceScaled: o.tp3Scaled, label: 'TP3', color: '#047857' });
    }
    return lines;
  }, [paperOrders, activeDataset]);

  const comparisonPoints = useMemo(() => {
    if (!chartSettings.overlays.showComparisonOverlay || !compDataset) return [];
    return alignComparisonSeries(visibleCandles, compDataset.importResult.candles);
  }, [chartSettings.overlays.showComparisonOverlay, compDataset, visibleCandles]);

  const mtfRows = useMemo(() => {
    if (!chartSettings.overlays.showMtfMatrix || !activeDataset || visibleCandles.length === 0) return [];
    return computeMtfTrendMatrix(visibleCandles, activeDataset.symbol);
  }, [chartSettings.overlays.showMtfMatrix, activeDataset, visibleCandles]);

  const propStatus = useMemo(
    () => evaluatePropChallenge(replayPaperClosed, activeDataset?.priceScale ?? 2, propConfig),
    [replayPaperClosed, activeDataset?.priceScale, propConfig],
  );

  const blindActive = Boolean(replayEnabled && chartSettings.overlays.blindReplayMode && !blindRevealed);

  const syncReplayTradesToJournal = (trades: readonly ReplayClosedPaperTrade[]) => {
    const div = 10 ** (activeDataset?.priceScale ?? 2);
    const newTrades: JournalTrade[] = trades.map((t) => {
      const entryPrice = t.entryPriceScaled / div;
      const exitPrice = t.exitPriceScaled / div;
      const slPrice = t.slScaled !== null ? t.slScaled / div : null;
      const tpPrice = t.tpScaled !== null ? t.tpScaled / div : null;
      const grossPnl = t.grossPnlScaled / div;
      const fees = Math.max(0, (t.grossPnlScaled - t.netPnlScaled) / div);
      const netPnl = t.netPnlScaled / div;
      const noteParts: string[] = [];
      if (t.notes) noteParts.push(t.notes);
      if (t.checklistPct !== undefined) noteParts.push(`Checklist ${t.checklistPct}%`);
      if (t.maeScaled !== undefined && t.mfeScaled !== undefined) {
        noteParts.push(`MAE ${(t.maeScaled / div).toFixed(activeDataset?.priceScale ?? 2)} / MFE ${(t.mfeScaled / div).toFixed(activeDataset?.priceScale ?? 2)}`);
      }
      if (replayTradeSnapshots[t.id]) noteParts.push('Auto-snapshot captured on exit');
      return {
        id: t.id,
        timestamp_open: new Date(t.entryTsUtc).toISOString(),
        timestamp_close: new Date(t.exitTsUtc).toISOString(),
        open_ms: t.entryTsUtc,
        close_ms: t.exitTsUtc,
        symbol: t.symbol,
        side: t.side,
        entry_price: entryPrice,
        exit_price: exitPrice,
        sl: slPrice,
        tp: tpPrice,
        volume_lots: t.qty,
        pnl_currency: grossPnl,
        net_pnl: netPnl,
        pips: null,
        fees,
        swap: 0,
        source_tag: 'replay_paper_sim',
        account_id: 'REPLAY_SIM',
        setup_tag: t.setupTag ?? t.reason,
        emotion_tag: t.emotionTag ?? '',
        notes: noteParts.join(' · '),
        r_multiple: computeRMultiple(t.side, entryPrice, exitPrice, slPrice, netPnl, journalData.rules.riskBaseline1R),
        session: classifySessionUtc(t.entryTsUtc),
      };
    });
    setJournalData((prev) => ({
      ...prev,
      trades: [...prev.trades, ...newTrades],
    }));
    setNotice(`Synced ${newTrades.length} Replay trade(s) into Trading Journal.`);
  };

  const exportPortableBackup = () => {
    const bundle = collectSnapshot(`export_${Date.now()}`, 'manual_ctrl_s');
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meridian_backup_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.meridian.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice('Exported portable .meridian.json backup (includes full Replay checkpoint & drawings).');
  };

  const handleImportBackup = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as SaveAllRequest;
      applyRestoredSnapshot(parsed);
      saveController.markDirty();
      setNotice('Imported .meridian.json workspace backup successfully.');
    } catch (err) {
      setNotice(`Backup import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const activeToolMeta = getToolEntry(activeTool);
  const paneCount = paneCountForPreset(layoutPreset);
  const saveLabel =
    saveState.phase === 'saving'
      ? 'Saving…'
      : saveState.phase === 'saved' && saveState.lastSavedAtUtc
        ? `Saved ${new Date(saveState.lastSavedAtUtc).toLocaleTimeString()}${saveState.lastBackend === 'browser_local' ? ' (Browser)' : ' (SQLite)'}`
        : saveState.phase === 'error'
          ? 'Save FAILED'
          : saveState.phase === 'dirty'
            ? '• Unsaved'
            : 'Ctrl+S Save All';

  if (appMode === 'journal') {
    return (
      <TradingJournal
        data={journalData}
        onChange={(next) => {
          setJournalData(next);
          saveController.markDirty();
        }}
        onSwitchToChart={() => setAppMode('chart')}
        onSaveAll={() => void saveController.saveNow('manual_ctrl_s')}
        saveLabel={saveLabel}
        savePhase={saveState.phase}
        replayTrades={replaySnap?.trades ?? []}
        activeSymbol={activeDataset?.symbol ?? null}
        activePriceScale={activeDataset?.priceScale ?? 2}
        theme={theme}
        onToggleTheme={() => {
          setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
          saveController.markDirty();
        }}
      />
    );
  }

  return (
    <div className="ws-root">
      {/* Top Toolbar */}
      <header className="ws-topbar">
        <div className="ws-group">
          <button
            type="button"
            className="tv-symbol-btn"
            data-testid="symbol-search-btn"
            onClick={() => setSymbolSearchQuery('')}
            title="Switch symbol directly via configured API key"
          >
            <SearchIcon size={15} />
            <strong>{fetchingKey ? 'Loading…' : activeDataset ? activeDataset.symbol : 'XAUUSD'}</strong>
          </button>
          <span className="sym-pill" style={{ background: 'transparent', padding: '0 4px', fontSize: 11, color: 'var(--muted)', fontWeight: 500 }}>
            {activeDataset ? `${activeDataset.symbol} · ${activeDataset.venue}` : fetchError ? 'API Error' : 'Loading…'}
          </span>
          <button
            type="button"
            className="tv-icon-btn"
            aria-label="CSV"
            title="Optional offline CSV import"
            onClick={() => {
              setImpError(null);
              setImpRejectSample([]);
              setImportOpen(true);
            }}
          >
            <PlusCircleIcon size={17} />
          </button>
          <span className="tv-vdiv" />
          {TIMEFRAMES.filter((tf) => favorites.timeframes.includes(tf) || tf === timeframe).map((tf) => (
            <button
              key={tf}
              type="button"
              className={`tv-flat-btn ${timeframe === tf ? 'tb-active' : ''}`}
              onClick={() => handleSwitchTimeframe(tf)}
            >
              {tf}
            </button>
          ))}
          <div className="tv-pop-anchor">
            <button
              type="button"
              className="tv-flat-btn"
              style={{ padding: '0 4px', fontSize: 10 }}
              title="Star / Pin Favorite Timeframes"
              aria-label="Timeframe favorites menu"
              data-testid="tf-fav-menu-btn"
              onClick={() => {
                setTfMenuOpen((v) => !v);
                setStyleMenuOpen(false);
              }}
            >
              ▾
            </button>
            {tfMenuOpen ? (
              <div className="tv-fav-pop" data-testid="tf-fav-menu">
                <div className="cat-flyout-hdr">
                  <span>Timeframes</span>
                  <button type="button" className="cat-flyout-close" onClick={() => setTfMenuOpen(false)}>✕</button>
                </div>
                {TIMEFRAMES.map((tf) => {
                  const isFav = favorites.timeframes.includes(tf);
                  return (
                    <div key={tf} className="cat-tool-row">
                      <button
                        type="button"
                        className="cat-tool-select"
                        onClick={() => {
                          handleSwitchTimeframe(tf);
                          setTfMenuOpen(false);
                        }}
                      >
                        <span className="cat-tool-lbl">{tf}</span>
                      </button>
                      <button
                        type="button"
                        className={`cat-star-btn ${isFav ? 'cat-star-on' : ''}`}
                        aria-label={isFav ? `Unstar ${tf}` : `Star ${tf}`}
                        data-testid={`star-tf-${tf}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setFavorites((prev) => ({ ...prev, timeframes: toggleFavoriteItem(prev.timeframes, tf) }));
                        }}
                      >
                        {isFav ? '★' : '☆'}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
          <div className="tv-pop-anchor">
            <button
              type="button"
              className="tv-flat-btn"
              style={{ fontSize: 10, padding: '0 5px' }}
              title="Custom Resolution (e.g., 5m, 1h, 30S, 100T, 1W, 1M, 12M)"
              data-testid="custom-res-btn"
              onClick={() => {
                setCustomResOpen((v) => !v);
                setCompareOpen(false);
                setTfMenuOpen(false);
                setStyleMenuOpen(false);
              }}
            >
              +Res
            </button>
            {customResOpen ? (
              <div className="tb-pop-card" data-testid="custom-res-pop">
                <div className="cat-flyout-hdr">
                  <span>Custom Resolution</span>
                  <button type="button" className="cat-flyout-close" onClick={() => setCustomResOpen(false)}>✕</button>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <input
                    className="ds-input"
                    style={{ flex: 1, minWidth: 0, fontSize: 11 }}
                    placeholder="1m, 5m, 1h, 30S, 1W, 12M"
                    value={customResInput}
                    onChange={(e) => setCustomResInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="tb-btn tb-primary"
                    onClick={() => {
                      const raw = customResInput.trim().toLowerCase();
                      if (!raw) return;
                      if ((TIMEFRAMES as readonly string[]).includes(raw)) {
                        handleSwitchTimeframe(raw as Timeframe);
                        setCustomResOpen(false);
                        setCustomResInput('');
                      } else {
                        setNotice(`Custom resolution "${customResInput.trim()}" is not natively served by the active feed (zero invented bars). Use 1m, 5m, 15m, 1h, 4h, or 1d.`);
                      }
                    }}
                  >
                    Go
                  </button>
                </div>
                <span className="mono-dim" style={{ fontSize: 9.5 }}>Supports seconds (xS), ticks (xT), weeks (xW), months (xM), years (12M) when feed provides them.</span>
              </div>
            ) : null}
          </div>
          <span className="tv-vdiv" />
          <span className="tv-icon-inline" title="Chart Style">
            <CandlesIcon size={16} />
            <select
              className="tv-flat-select"
              style={{ maxWidth: 86 }}
              aria-label="Chart style"
              value={chartStyle}
              onChange={(e) => setChartStyle(e.target.value as ChartSeriesStyle)}
            >
              {ALL_CHART_STYLES.map((st) => (
                <option key={st.id} value={st.id}>{st.label}</option>
              ))}
            </select>
          </span>
          {favorites.chartStyles.length > 1
            ? favorites.chartStyles.map((stId) => {
                const st = ALL_CHART_STYLES.find((x) => x.id === stId);
                if (!st) return null;
                return (
                  <button
                    key={st.id}
                    type="button"
                    className={`tv-flat-btn ${chartStyle === st.id ? 'tb-active' : ''}`}
                    style={{ fontSize: 10, padding: '0 4px' }}
                    title={`Quick switch: ${st.label}`}
                    onClick={() => setChartStyle(st.id)}
                  >
                    {st.short}
                  </button>
                );
              })
            : null}
          <div className="tv-pop-anchor">
            <button
              type="button"
              className="tv-flat-btn"
              style={{ padding: '0 4px', fontSize: 10 }}
              title="Star / Pin Favorite Chart Styles"
              aria-label="Chart style favorites menu"
              data-testid="style-fav-menu-btn"
              onClick={() => {
                setStyleMenuOpen((v) => !v);
                setTfMenuOpen(false);
              }}
            >
              ▾
            </button>
            {styleMenuOpen ? (
              <div className="tv-fav-pop" data-testid="style-fav-menu">
                <div className="cat-flyout-hdr">
                  <span>Chart Types</span>
                  <button type="button" className="cat-flyout-close" onClick={() => setStyleMenuOpen(false)}>✕</button>
                </div>
                {ALL_CHART_STYLES.map((st) => {
                  const isFav = favorites.chartStyles.includes(st.id);
                  return (
                    <div key={st.id} className="cat-tool-row">
                      <button
                        type="button"
                        className="cat-tool-select"
                        onClick={() => {
                          setChartStyle(st.id);
                          setStyleMenuOpen(false);
                        }}
                      >
                        <span className="cat-tool-lbl">{st.label}</span>
                      </button>
                      <button
                        type="button"
                        className={`cat-star-btn ${isFav ? 'cat-star-on' : ''}`}
                        aria-label={isFav ? `Unstar ${st.label}` : `Star ${st.label}`}
                        data-testid={`star-style-${st.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setFavorites((prev) => ({ ...prev, chartStyles: toggleFavoriteItem(prev.chartStyles, st.id) }));
                        }}
                      >
                        {isFav ? '★' : '☆'}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
          <div className="tv-pop-anchor">
            <button
              type="button"
              className="tv-flat-btn"
              style={{ fontSize: 12, padding: '0 4px' }}
              title="Compare Symbols (overlay second symbol)"
              aria-label="Compare Symbols"
              data-testid="compare-symbol-btn"
              onClick={() => {
                setCompareOpen((v) => !v);
                setCustomResOpen(false);
                setTfMenuOpen(false);
                setStyleMenuOpen(false);
              }}
            >
              ⊕
            </button>
            {compareOpen ? (
              <div className="tb-pop-card" data-testid="compare-symbol-pop">
                <div className="cat-flyout-hdr">
                  <span>Compare Symbol</span>
                  <button type="button" className="cat-flyout-close" onClick={() => setCompareOpen(false)}>✕</button>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <input
                    className="ds-input"
                    style={{ flex: 1, minWidth: 0, fontSize: 11 }}
                    placeholder="EUR/USD or BTCUSDT"
                    value={compSymbol}
                    onChange={(e) => setCompSymbol(e.target.value)}
                  />
                  <button
                    type="button"
                    className="tb-btn tb-primary"
                    onClick={() => {
                      const raw = compSymbol.trim().toUpperCase();
                      if (!raw) return;
                      const isCryptoPair = /^[A-Z]{2,6}USDT$/.test(raw);
                      const prov = isCryptoPair ? 'binance_spot' : twelvedataConfigured ? 'twelvedata' : 'binance_spot';
                      setCompStatus('Loading…');
                      void fetchCandlesDirect({
                        provider: prov,
                        symbol: raw,
                        timeframe,
                        basis: prov === 'twelvedata' ? 'mid' : 'last',
                        limit: 300,
                      })
                        .then((resp) => {
                          const scale = Math.max(resp.priceScale ?? 2, detectDecimalScale(resp.csv));
                          const volScale = detectVolumeScale(resp.csv);
                          const res = parseOhlcvCsv(resp.csv, {
                            venue: resp.venue,
                            symbol: resp.symbol,
                            timeframe: resp.timeframe,
                            priceBasis: resp.basis,
                            priceScale: scale,
                            volumeScale: volScale,
                            calendar: calendarForSymbol(resp.symbol),
                          });
                          if (res.candles.length === 0) {
                            setCompStatus('0 valid rows returned.');
                            return;
                          }
                          setCompDataset({
                            id: `comp_${resp.venue}_${resp.symbol}_${resp.timeframe}`,
                            venue: resp.venue,
                            symbol: resp.symbol,
                            baseTimeframe: resp.timeframe,
                            priceBasis: resp.basis,
                            priceScale: scale,
                            importResult: res,
                          });
                          setChartSettings((cs) => ({
                            ...cs,
                            overlays: { ...cs.overlays, showComparisonOverlay: true, showCorrelationPane: true },
                          }));
                          setCompStatus(`${resp.symbol} (${res.candles.length} bars)`);
                          setCompareOpen(false);
                        })
                        .catch((err) => setCompStatus(err instanceof Error ? err.message : String(err)));
                    }}
                  >
                    Add
                  </button>
                </div>
                {compDataset ? (
                  <button
                    type="button"
                    className="tb-btn"
                    style={{ fontSize: 10 }}
                    onClick={() => {
                      setCompDataset(null);
                      setCompStatus(null);
                      setCompareOpen(false);
                    }}
                  >
                    Clear {compDataset.symbol}
                  </button>
                ) : null}
                {compStatus ? <span className="mono-dim" style={{ fontSize: 9.5 }}>{compStatus}</span> : null}
              </div>
            ) : null}
          </div>
          <select
            className="tv-flat-select"
            aria-label="Price scale mode"
            value={priceScaleMode}
            onChange={(e) => setPriceScaleMode(e.target.value as PriceScaleMode)}
          >
            <option value="linear">Linear</option>
            <option value="log">Log</option>
            <option value="percent">%</option>
          </select>
          <span className="tv-vdiv" />
          <button
            type="button"
            className="tv-icon-btn"
            title="Indicators & Templates"
            onClick={() => setSideTab('indicators')}
          >
            <IndicatorsFxIcon size={17} />
          </button>
          <span className="tv-icon-inline" title="Grid Layout">
            <GridLayoutIcon size={15} />
            <select
              className="tv-flat-select"
              aria-label="Layout grid"
              value={layoutPreset}
              onChange={(e) => setLayoutPreset(e.target.value as LayoutPreset)}
            >
              <option value="1x1">1×1</option>
              <option value="1x2">1×2</option>
              <option value="2x1">2×1</option>
              <option value="2x2">2×2</option>
            </select>
          </span>
          <button
            type="button"
            className="tv-icon-btn"
            title="Quick Search (Ctrl+K)"
            data-testid="quick-search-toolbar-btn"
            onClick={() => setQuickSearchOpen(true)}
          >
            <SearchIcon size={16} />
          </button>
          <span className="tv-vdiv" />
          <button
            type="button"
            className="tv-icon-btn"
            title="Undo drawing (Ctrl+Z)"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
          >
            <UndoIcon size={16} />
          </button>
          <button
            type="button"
            className="tv-icon-btn"
            title="Redo drawing (Ctrl+Y)"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
          >
            <RedoIcon size={16} />
          </button>
        </div>

        <div className="ws-group">
          <button
            type="button"
            className={`tv-flat-btn ${replayEnabled ? 'tb-replay-on' : 'tv-replay-btn'}`}
            onClick={handleToggleReplay}
            disabled={!activeDataset}
            title="Bar Replay Mode (#1 Priority — strict zero look-ahead)"
          >
            {replayEnabled ? '■ Exit Replay' : '▶ Replay'}
          </button>
          {replayEnabled && replaySnap && replayCtrlRef.current ? (
            <div className="tb-replay-strip" data-testid="topbar-replay-strip">
              <button
                type="button"
                className="tv-flat-btn"
                style={{ padding: '0 4px', fontSize: 11 }}
                title="Play / Pause Replay"
                onClick={() => {
                  const ctrl = replayCtrlRef.current!;
                  if (replaySnap.state === 'playing') ctrl.pause();
                  else ctrl.play();
                  setReplaySnap(ctrl.getSnapshot(timeframe));
                }}
              >
                {replaySnap.state === 'playing' ? '❚❚' : '▶'}
              </button>
              <button
                type="button"
                className="tv-flat-btn"
                style={{ padding: '0 4px', fontSize: 11 }}
                title="Step Forward 1 Bar"
                onClick={() => {
                  const next = replayCtrlRef.current!.stepForward(timeframe);
                  setReplaySnap(next);
                  evaluateReplayAlerts(next);
                  saveController.markDirty();
                }}
              >
                ⏭
              </button>
              <select
                className="tv-flat-select"
                aria-label="Replay speed"
                style={{ fontSize: 10, maxWidth: 52 }}
                value={replaySnap.speedMultiplier}
                onChange={(e) => {
                  const ctrl = replayCtrlRef.current!;
                  ctrl.setSpeed(Number(e.target.value));
                  setReplaySnap(ctrl.getSnapshot(timeframe));
                }}
              >
                {[0.1, 0.25, 0.5, 1, 2, 5, 10].map((sp) => (
                  <option key={sp} value={sp}>{sp}x</option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="tb-zoom-group" data-testid="topbar-zoom-group">
            <button type="button" className="tv-icon-btn" title="Zoom In (Ctrl+Up)" aria-label="Zoom in" onClick={() => emitNav('zoom', 1)}>+</button>
            <button type="button" className="tv-icon-btn" title="Zoom Out (Ctrl+Down)" aria-label="Zoom out" onClick={() => emitNav('zoom', -1)}>−</button>
            <button type="button" className="tv-icon-btn" title="Reset Zoom (Alt+R)" aria-label="Reset zoom" onClick={() => emitNav('reset')}>⟲</button>
          </div>
          <div className="tv-pop-anchor">
            <button
              type="button"
              className="tv-icon-btn"
              data-testid="publish-share-btn"
              aria-label="Publish / Share Snapshot"
              title="Publish / Share Snapshot"
              onClick={() => {
                handleTakeSnapshot();
                setShareOpen((v) => !v);
              }}
            >
              ↗
            </button>
            {shareOpen ? (
              <div className="tb-pop-card tb-pop-card-right" data-testid="publish-share-pop">
                <div className="cat-flyout-hdr">
                  <span>Publish / Share</span>
                  <button type="button" className="cat-flyout-close" onClick={() => setShareOpen(false)}>✕</button>
                </div>
                <button type="button" className="tb-btn" onClick={() => { handleTakeSnapshot(); setShareOpen(false); }}>Download Snapshot PNG</button>
                <button type="button" className="tb-btn" onClick={() => { void handleCopySnapshotImage(); setShareOpen(false); }}>Copy Image to Clipboard</button>
                <button type="button" className="tb-btn" onClick={() => { handleCopySnapshotSummary(); setShareOpen(false); }}>Copy Summary Link</button>
              </div>
            ) : null}
          </div>
          <button type="button" className="tv-flat-btn" onClick={() => setPineOpen((v) => !v)}>
            Script / Tester
          </button>
          <button
            type="button"
            className="tv-flat-btn"
            onClick={() => setAppMode('journal')}
            title="Open Trading Journal & Visual Analytics Dashboard"
          >
            Journal
          </button>
          <span className="tv-vdiv" />
          <button type="button" className="tv-flat-btn" onClick={exportPortableBackup} title="Export full JSON backup including Replay state">
            Export
          </button>
          <button type="button" className="tv-flat-btn" onClick={() => backupInputRef.current?.click()} title="Import .meridian.json backup">
            Restore
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,.meridian.json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportBackup(f);
              e.target.value = '';
            }}
          />
          <span className={`save-pill save-${saveState.phase}`} data-testid="save-status-pill" title={saveState.lastError ?? 'Ctrl+S saves everything'}>
            {saveLabel}
          </span>
          <button type="button" className="tv-save-btn" onClick={() => void saveController.saveNow('manual_ctrl_s')}>
            Save All
          </button>
          <span className="tv-vdiv" />
          <button
            type="button"
            className="tv-icon-btn"
            title="Screener (Ctrl+Shift+E)"
            onClick={() => setScreenerOpen(true)}
          >
            <ScreenerIcon size={16} />
          </button>
          <button
            type="button"
            className="tv-icon-btn"
            title="Paper Order Panel (Shift+T)"
            onClick={() => setOrderPanelOpen((v) => !v)}
          >
            <OrderPanelIcon size={16} />
          </button>
          <button
            type="button"
            className="tv-icon-btn"
            title="Paper DOM Ladder (Shift+D)"
            onClick={() => setDomOpen((v) => !v)}
          >
            <DomLadderIcon size={16} />
          </button>
          <button
            type="button"
            className="tv-icon-btn"
            title="Keyboard Shortcuts (?)"
            data-testid="hotkeys-btn"
            onClick={() => setHotkeysHelpOpen(true)}
          >
            <KeyboardIcon size={16} />
          </button>
          <button
            type="button"
            className="tv-icon-btn"
            title="Alerts Panel (Alt+A)"
            onClick={() => setSideTab('alerts')}
          >
            <AlertClockIcon size={17} />
          </button>
          <button
            type="button"
            className="tv-icon-btn"
            data-testid="theme-studio-btn"
            onClick={() => setThemeStudioOpen(true)}
            title="Theme Studio — 15 Editable Chart Themes"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="13.5" cy="6.5" r="1.2" fill="currentColor" />
              <circle cx="17.5" cy="10.5" r="1.2" fill="currentColor" />
              <circle cx="8.5" cy="7.5" r="1.2" fill="currentColor" />
              <circle cx="6.5" cy="12.5" r="1.2" fill="currentColor" />
              <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c1 0 1.8-.8 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.8-.5-1.2 0-1 .8-1.8 1.8-1.8H17c2.8 0 5-2.2 5-5 0-4.9-4.5-9-10-9z" />
            </svg>
          </button>
          <button
            type="button"
            className="tv-icon-btn"
            data-testid="chart-settings-btn"
            onClick={handleOpenChartSettings}
            title="Chart Settings (Ctrl+,)"
          >
            <SettingsGearIcon size={17} />
          </button>
          <button
            type="button"
            className="tv-icon-btn"
            title="Toggle Fullscreen (Shift+F)"
            onClick={handleToggleFullscreen}
          >
            <FullscreenIcon size={17} />
          </button>
          <button
            type="button"
            className="tv-icon-btn"
            title="Take Chart Snapshot PNG (Ctrl+Alt+S)"
            onClick={handleTakeSnapshot}
          >
            <CameraIcon size={17} />
          </button>
          <span className="tv-vdiv" />
          <button
            type="button"
            className="tv-dark-toggle"
            role="switch"
            aria-checked={theme === 'dark'}
            data-testid="theme-toggle-btn"
            onClick={handleToggleTheme}
            title="Toggle Dark / Light Platform Theme"
          >
            <span>Dark Mode</span>
            <span className={`tv-switch-track ${theme === 'dark' ? 'on' : ''}`}>
              <span className="tv-switch-knob" />
            </span>
          </button>
        </div>
      </header>

      {wsTabs.length > 1 ? (
        <div className="ws-tabs-bar" data-testid="ws-tabs-bar">
          {wsTabs.map((t, idx) => (
            <button
              key={t.id}
              type="button"
              className={`ws-tab ${t.id === activeTabId ? 'active' : ''}`}
              onClick={() => {
                setActiveTabId(t.id);
                if (t.datasetId) setActiveDatasetId(t.datasetId);
                setTimeframe(t.timeframe);
              }}
              title={`Ctrl+${idx + 1}`}
            >
              <span>{t.label}</span>
              <span
                role="button"
                aria-label={`Close ${t.label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleTabClose(t.id);
                }}
              >
                ×
              </span>
            </button>
          ))}
          <button type="button" className="ws-tab" onClick={handleTabNew} title="New Tab (Ctrl+T)">+</button>
        </div>
      ) : null}

      {saveState.phase === 'error' && saveState.lastError ? (
        <div className="strip strip-err" role="alert">
          <strong>Save failed:</strong> {saveState.lastError} (Use <strong>Export</strong> to download a full <code>.meridian.json</code> backup.)
        </div>
      ) : null}
      {notice ? (
        <div className="strip strip-ok" onClick={() => setNotice(null)} title="Click to dismiss">
          {notice}
        </div>
      ) : null}
      {activeTool !== 'cursor' && activeToolMeta ? (
        <div className="strip strip-info">
          <strong>{activeToolMeta.label}:</strong> click {pendingAnchors.length + 1} of {activeToolMeta.clicks} (press <code>Esc</code> to cancel)
          {activeTool === 'text_callout' ? (
            <input
              className="bm-input"
              style={{ marginLeft: 10 }}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Note text"
            />
          ) : null}
        </div>
      ) : null}

      {/* Main Body */}
      <div className="ws-body">
        {/* Categorized Left Drawing Toolbar */}
        <CategorizedDrawingRail
          activeTool={activeTool}
          cursorMode={cursorMode}
          favoriteTools={favorites.tools}
          onSelectTool={handleSelectTool}
          onToggleFavorite={(toolId) =>
            setFavorites((prev) => ({ ...prev, tools: toggleFavoriteItem(prev.tools, toolId) }))
          }
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          magnetEnabled={magnetEnabled}
          magnetStrength={chartSettings.overlays.magnetStrength}
          magnetSnapIndicators={magnetSnapIndicators}
          onToggleMagnet={() => setMagnetEnabled((m) => !m)}
          onChangeMagnetStrength={(s) => {
            setChartSettings((cs) => ({ ...cs, overlays: { ...cs.overlays, magnetStrength: s } }));
            saveController.markDirty();
          }}
          onToggleMagnetIndicators={() => setMagnetSnapIndicators((v) => !v)}
          stayInDrawingMode={stayInDrawingMode}
          onToggleStayInDrawingMode={() => setStayInDrawingMode((v) => !v)}
          allDrawingsLocked={drawings.length > 0 && drawings.every((d) => d.locked)}
          onToggleLockAllDrawings={() => {
            if (drawings.length === 0) return;
            const shouldLock = !drawings.every((d) => d.locked);
            pushDrawingMutation(drawings.map((d) => ({ ...d, locked: shouldLock })));
            setNotice(shouldLock ? 'Locked all drawings.' : 'Unlocked all drawings.');
          }}
          drawingsHidden={drawingsHidden}
          indicatorsHidden={indicatorsHidden}
          ordersHidden={ordersHidden}
          onToggleHideDrawings={() => setDrawingsHidden((v) => !v)}
          onToggleHideIndicators={() => setIndicatorsHidden((v) => !v)}
          onToggleHideOrders={() => setOrdersHidden((v) => !v)}
          syncDrawings={syncDrawings}
          onToggleSyncDrawings={() => {
            setSyncDrawings((v) => {
              const next = !v;
              setNotice(`Sync drawings across layout: ${next ? 'ON' : 'OFF'}.`);
              return next;
            });
          }}
          onOpenObjectTree={() => setSideTab('drawings')}
          showVolume={showVolume}
          onToggleVolume={() => {
            setShowVolume((v) => !v);
            setEnabledIndicators((prev) => {
              const next = new Set(prev);
              if (next.has('Volume')) next.delete('Volume');
              else next.add('Volume');
              return next;
            });
          }}
        />

        {/* Center Chart Grid + Floating Favorites Toolbar + Floating Drawing Toolbar + Replay Bar + Pine Drawer */}
        <main className="ws-center" style={{ position: 'relative' }}>
          {favorites.barVisible ? (
            <FloatingFavoritesToolbar
              favoriteTools={favorites.tools}
              activeTool={activeTool}
              cursorMode={cursorMode}
              pos={favorites.barPos}
              onSelectTool={handleSelectTool}
              onMovePos={(next) => setFavorites((prev) => ({ ...prev, barPos: next }))}
              onReorder={(fromIdx, toIdx) =>
                setFavorites((prev) => ({ ...prev, tools: reorderFavoriteItem(prev.tools, fromIdx, toIdx) }))
              }
            />
          ) : null}
          {selectedDrawing && activeDataset && !settingsDrawing ? (
            <FloatingDrawingToolbar
              drawing={selectedDrawing}
              theme={theme}
              templates={drawingTemplates}
              onUpdateStyle={(nextStyle) => {
                pushDrawingMutation(updateDrawingStyle(drawings, selectedDrawing.id, nextStyle));
              }}
              onOpenSettings={() => handleOpenDrawingSettings(selectedDrawing.id)}
              onToggleLock={() => pushDrawingMutation(toggleDrawingLock(drawings, selectedDrawing.id))}
              onToggleVisible={() => pushDrawingMutation(toggleDrawingVisibility(drawings, selectedDrawing.id))}
              onClone={() => {
                const newId = `dr_${Date.now()}`;
                const next = cloneDrawing(drawings, selectedDrawing.id, newId, Math.round(10 ** (activeDataset.priceScale - 1)));
                pushDrawingMutation(next);
                setSelectedDrawingId(newId);
              }}
              onDelete={() => {
                const res = deleteDrawingSafe(drawings, selectedDrawing.id);
                if (!res.deleted) setDrawingError(res.blockedReason);
                else {
                  pushDrawingMutation(res.next);
                  setSelectedDrawingId(null);
                  setDrawingError(null);
                }
              }}
              onCreateAlert={() => handleAttachDrawingAlert(selectedDrawing)}
              onSaveTemplate={(name, st) => handleSaveDrawingTemplate(selectedDrawing.kind, name, st)}
              onSetDefaultTemplate={(st) => handleSetDefaultDrawingTemplate(selectedDrawing.kind, st)}
            />
          ) : null}
          <div className={`chart-grid grid-${maximizedPane !== null ? '1x1' : layoutPreset}`}>
            {(maximizedPane !== null ? [maximizedPane] : Array.from({ length: paneCount }, (_, i) => i)).map((idx) => {
              const paneTf = paneTimeframes[idx] ?? timeframe;
              let paneCandles = visibleCandles;
              let paneGaps = visibleGaps;
              if (paneCount > 1 && paneTf !== timeframe && activeDataset) {
                const cal = calendarForSymbol(activeDataset.symbol);
                const baseBars = replayEnabled && replaySnap ? replaySnap.window.candles : activeDataset.importResult.candles;
                try {
                  paneCandles = aggregateCandles(baseBars, paneTf, cal);
                  paneGaps = detectGaps(paneCandles, cal);
                } catch {
                  paneCandles = baseBars;
                }
              }
              const tradeMarkers: ChartTradeMarker[] = [
                ...(replaySnap?.trades ?? []).map((t): ChartTradeMarker => ({
                  id: `${t.id}_${t.seq}`,
                  utcTs: t.executed_at_utc,
                  priceScaled: t.price_scaled,
                  kind: t.side === 'long' ? 'buy' : t.side === 'short' ? 'sell' : 'exit',
                  label: t.side === 'long' ? 'LONG' : t.side === 'short' ? 'SHORT' : 'CLOSE',
                })),
                ...replayPaperClosed.flatMap((t): ChartTradeMarker[] => [
                  { id: `${t.id}_in`, utcTs: t.entryTsUtc, priceScaled: t.entryPriceScaled, kind: t.side === 'long' ? 'buy' : 'sell', label: t.side.toUpperCase() },
                  { id: `${t.id}_out`, utcTs: t.exitTsUtc, priceScaled: t.exitPriceScaled, kind: 'exit', label: t.reason === 'sl_hit' ? 'SL' : t.reason === 'tp_hit' ? 'TP' : 'EXIT' },
                ]),
              ];
              return (
              <ChartPane
                key={idx}
                paneId={`p${idx}`}
                isFocused={focusedPane === idx}
                onFocus={() => setFocusedPane(idx)}
                candles={paneCandles}
                gaps={paneGaps}
                priceScale={activeDataset?.priceScale ?? 2}
                style={chartStyle}
                priceScaleMode={priceScaleMode}
                priceScaleInverted={priceScaleInverted}
                indicators={indicatorPlots}
                drawings={
                  activeDataset
                    ? drawings.filter((d) => d.symbol === activeDataset.symbol && d.venue === activeDataset.venue)
                    : drawings
                }
                drawingsHidden={drawingsHidden}
                selectedDrawingId={selectedDrawingId}
                activeTool={activeTool}
                cursorMode={cursorMode}
                magnetSnapIndicators={magnetSnapIndicators}
                indicatorsHidden={indicatorsHidden}
                ordersHidden={ordersHidden}
                indicatorLegend={indicatorLegendProps}
                onEraseDrawing={(drawingId) => {
                  const res = deleteDrawingSafe(drawings, drawingId);
                  if (!res.deleted) setDrawingError(res.blockedReason);
                  else {
                    pushDrawingMutation(res.next);
                    if (selectedDrawingId === drawingId) setSelectedDrawingId(null);
                    setNotice('Erased drawing.');
                  }
                }}
                pendingAnchors={pendingAnchors}
                magnetEnabled={magnetEnabled}
                ctrlHeld={ctrlHeld}
                shiftHeld={shiftHeld}
                replayMode={replayEnabled}
                venueLabel={activeDataset?.venue ?? 'NO_VENUE'}
                symbolLabel={activeDataset?.symbol ?? 'NO_SYMBOL'}
                priceBasisLabel={activeDataset?.priceBasis ?? 'last'}
                showVolume={showVolume}
                theme={theme}
                activeTheme={activeChartTheme}
                timeframe={paneTf}
                paneTimeframe={paneTf}
                onChangePaneTimeframe={(nextTf) => setPaneTimeframes((prev) => ({ ...prev, [idx]: nextTf }))}
                chartSettings={chartSettings}
                alertLines={chartAlertLines}
                paperOrderLines={paperOrderLines}
                comparisonPoints={comparisonPoints}
                {...(compDataset ? { comparisonLabel: compDataset.symbol } : {})}
                blindMode={blindActive}
                onDragOrderLine={(orderId, field, nextPriceScaled) => {
                  setPaperOrders((prev) =>
                    prev.map((o) => {
                      if (o.id !== orderId) return o;
                      if (field === 'entry') return { ...o, priceScaled: nextPriceScaled };
                      if (field === 'sl') return { ...o, slScaled: nextPriceScaled };
                      if (field === 'tp') return { ...o, tpScaled: nextPriceScaled };
                      if (field === 'tp2') return { ...o, tp2Scaled: nextPriceScaled };
                      return { ...o, tp3Scaled: nextPriceScaled };
                    }),
                  );
                }}
                onDragAlertLine={(alertId, nextPriceScaled) => {
                  setAlertRules((prev) =>
                    prev.map((a) =>
                      a.id === alertId
                        ? { ...a, threshold_scaled: nextPriceScaled, message: `${a.symbol} ${a.condition} ${formatScaledPrice(nextPriceScaled, a.price_scale)}` }
                        : a,
                    ),
                  );
                  saveController.markDirty();
                }}
                orderFlow={activeDataset ? orderFlowBySymbol[`${activeDataset.venue}:${activeDataset.symbol}`] ?? [] : []}
                newsEvents={newsEvents}
                replayTradeMarkers={tradeMarkers}
                liquidations={liquidations}
                onMoveDrawingAnchors={(drawingId, nextAnchors, commit, isClone) => {
                  if (isClone && commit) {
                    const orig = drawings.find((x) => x.id === drawingId);
                    if (!orig) return;
                    const cloned = createDrawing({
                      id: `dr_${Date.now()}_cdrag`,
                      kind: orig.kind,
                      venue: orig.venue,
                      symbol: orig.symbol,
                      anchors: nextAnchors,
                      label: orig.label ?? null,
                    });
                    const withStyle = { ...cloned, style_json: orig.style_json };
                    pushDrawingMutation([...drawings, withStyle]);
                    setSelectedDrawingId(withStyle.id);
                    setNotice('Cloned drawing via Ctrl+Drag.');
                    return;
                  }
                  if (commit) pushDrawingMutation(updateDrawingAnchors(drawings, drawingId, nextAnchors));
                  else setDrawings((prev) => updateDrawingAnchors(prev, drawingId, nextAnchors));
                }}
                onOpenChartSettings={handleOpenChartSettings}
                onToggleTheme={handleToggleTheme}
                rangeRequest={rangeRequest}
                navCommand={navCommand}
                canMaximize={paneCount > 1}
                onToggleMaximize={() => setMaximizedPane((m) => (m === idx ? null : idx))}
                onAltClickPane={() => setMaximizedPane((m) => (m === idx ? null : idx))}
                onPlaceAnchor={handlePlaceAnchor}
                onCommitBrush={handleCommitBrush}
                onShiftClickMeasure={(anchor) => {
                  setActiveTool('price_date_measure');
                  setPendingAnchors([anchor]);
                }}
                onCtrlSelectDrawing={(id) => {
                  setSelectedTreeIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(id)) next.delete(id);
                    else next.add(id);
                    return next;
                  });
                  setSelectedDrawingId(id);
                }}
                onSelectDrawing={(id) => {
                  setSelectedDrawingId(id);
                  setDrawingError(null);
                }}
                externalCrosshair={syncedCrosshair.origin !== idx ? syncedCrosshair.pos : null}
                onCrosshairMove={(pos) => {
                  syncBusRef.current.publish('crosshair', 'G1', `p${idx}`, pos);
                  setSyncedCrosshair({ origin: idx, pos });
                }}
                onFrameTime={(ms) => {
                  perfRef.current.recordFrame(ms);
                  const snap = perfRef.current.snapshot();
                  if (snap.sampleCount % 10 === 0) {
                    setFpsText(`${snap.avgFps} FPS · ${snap.pressure.toUpperCase()}`);
                  }
                }}
              />
              );
            })}
          </div>

          {/* TradingView-Style Bottom Date Range & Scale Bar */}
          <div className="tv-bottom-bar" data-testid="tv-bottom-bar">
            <div className="tv-bottom-group">
              <button
                type="button"
                className={`tv-icon-btn fav-toggle-btn ${favorites.barVisible ? 'fav-toggle-on' : ''}`}
                style={{ width: 24, height: 24 }}
                title={favorites.barVisible ? 'Hide Favorites Toolbar' : 'Show Favorites Toolbar'}
                aria-label="Toggle Favorites Toolbar"
                data-testid="fav-bar-toggle-btn"
                onClick={() => setFavorites((prev) => ({ ...prev, barVisible: !prev.barVisible }))}
              >
                {favorites.barVisible ? '★' : '☆'}
              </button>
              <span className="tv-vdiv" style={{ height: 14 }} />
              {(
                [
                  ['All', 'all'],
                  ['1y', 365],
                  ['6m', 180],
                  ['3m', 90],
                  ['1m', 30],
                  ['5d', 240],
                  ['1d', 96],
                ] as const
              ).map(([label, bars]) => (
                <button
                  key={label}
                  type="button"
                  className="tv-range-btn"
                  disabled={!activeDataset}
                  onClick={() => setRangeRequest({ bars, nonce: Date.now() })}
                >
                  {label}
                </button>
              ))}
              <span className="tv-vdiv" style={{ height: 14 }} />
              <button
                type="button"
                className="tv-icon-btn"
                style={{ width: 24, height: 24 }}
                title="Go to Date (Alt+G)"
                onClick={() => {
                  if (activeDataset) setGotoDateOpen(true);
                  else setSymbolSearchQuery('');
                }}
              >
                <CalendarJumpIcon size={15} />
              </button>
              {drawingsHidden ? (
                <button
                  type="button"
                  className="tv-scale-btn active"
                  title="Show all drawings (Ctrl+Alt+H)"
                  onClick={() => setDrawingsHidden(false)}
                >
                  Drawings Hidden
                </button>
              ) : null}
              {maximizedPane !== null ? (
                <button
                  type="button"
                  className="tv-scale-btn active"
                  title="Restore multi-chart grid (Alt+Enter)"
                  onClick={() => setMaximizedPane(null)}
                >
                  Restore Grid
                </button>
              ) : null}
              {liveStreamState !== 'OFF' ? (
                <span
                  className="tv-scale-btn"
                  data-testid="live-stream-pill"
                  style={{
                    cursor: 'default',
                    fontWeight: 700,
                    color:
                      liveStreamState === 'LIVE'
                        ? 'var(--ok)'
                        : liveStreamState === 'STALE'
                          ? 'var(--err)'
                          : '#f59e0b',
                  }}
                >
                  ● {liveStreamState}
                </span>
              ) : null}
              {blindActive ? (
                <button
                  type="button"
                  className="tv-scale-btn active"
                  data-testid="blind-reveal-btn"
                  title="Reveal hidden symbol and dates"
                  onClick={() => {
                    setBlindRevealed(true);
                    setNotice('Blind Replay revealed symbol, venue, and timestamps.');
                  }}
                >
                  Reveal
                </button>
              ) : null}
            </div>
            <div className="tv-bottom-group">
              <span className="tv-clock">{utcClock} (UTC)</span>
              <span className="tv-vdiv" style={{ height: 14 }} />
              <button
                type="button"
                className={`tv-scale-btn ${priceScaleInverted ? 'active' : ''}`}
                title="Invert price scale (Alt+I)"
                onClick={() => setPriceScaleInverted((v) => !v)}
              >
                inv
              </button>
              <button
                type="button"
                className={`tv-scale-btn ${priceScaleMode === 'percent' ? 'active' : ''}`}
                title="Percent scale (Alt+P)"
                onClick={() => setPriceScaleMode((m) => (m === 'percent' ? 'linear' : 'percent'))}
              >
                %
              </button>
              <button
                type="button"
                className={`tv-scale-btn ${priceScaleMode === 'log' ? 'active' : ''}`}
                title="Logarithmic scale (Alt+L)"
                onClick={() => setPriceScaleMode((m) => (m === 'log' ? 'linear' : 'log'))}
              >
                log
              </button>
              <button
                type="button"
                className={`tv-scale-btn ${priceScaleMode === 'linear' && !priceScaleInverted ? 'active' : ''}`}
                title="Auto / Reset view (Alt+R)"
                onClick={() => {
                  setPriceScaleMode('linear');
                  setPriceScaleInverted(false);
                  emitNav('reset');
                }}
              >
                auto
              </button>
              <button
                type="button"
                className="tv-icon-btn"
                style={{ width: 24, height: 24 }}
                title="Chart & Scale Settings (Ctrl+,)"
                onClick={handleOpenChartSettings}
              >
                <HexagonGearIcon size={15} />
              </button>
            </div>
          </div>

          {/* #1 PRIORITY REPLAY CONTROL BAR */}
          {replayEnabled && replaySnap && activeDataset ? (
            <div className="replay-wrap">
              <div className="replay-bar" data-testid="replay-bar">
                <button
                  type="button"
                  className="tb-btn"
                  onClick={() => {
                    setReplaySnap(replayCtrlRef.current!.stepBackward(timeframe));
                    saveController.markDirty();
                  }}
                  title="Step Back (ArrowLeft)"
                >
                  ⏮
                </button>
                <button
                  type="button"
                  className="tb-btn tb-replay-on"
                  onClick={() => {
                    if (replaySnap.state === 'playing') replayCtrlRef.current!.pause();
                    else replayCtrlRef.current!.play();
                    setReplaySnap(replayCtrlRef.current!.getSnapshot(timeframe));
                  }}
                  title="Play / Pause (Space)"
                >
                  {replaySnap.state === 'playing' ? '⏸ Pause' : '▶ Play'}
                </button>
                <button
                  type="button"
                  className="tb-btn"
                  onClick={() => {
                    const next = replayCtrlRef.current!.stepForward(timeframe);
                    setReplaySnap(next);
                    evaluateReplayAlerts(next);
                    saveController.markDirty();
                  }}
                  title="Step Forward (ArrowRight)"
                >
                  ⏭
                </button>
                <select
                  className="tb-select"
                  value={replaySnap.speedMultiplier}
                  onChange={(e) => {
                    replayCtrlRef.current!.setSpeed(Number(e.target.value));
                    setReplaySnap(replayCtrlRef.current!.getSnapshot(timeframe));
                    saveController.markDirty();
                  }}
                >
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>{s}×</option>
                  ))}
                </select>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, replaySnap.totalBars - 1)}
                  value={replaySnap.cursorIndex}
                  className="replay-scrubber"
                  title="Jump to bar"
                  onChange={(e) => {
                    const idx = Number(e.target.value);
                    const targetTs = activeDataset.importResult.candles[idx]?.open_time_utc;
                    if (targetTs !== undefined) {
                      setReplaySnap(replayCtrlRef.current!.jumpToTimestamp(targetTs, timeframe));
                      saveController.markDirty();
                    }
                  }}
                />
                <span className="mono-sm">
                  {replaySnap.cursorIndex + 1}/{replaySnap.totalBars}
                </span>
                <span className="sep" />
                <button
                  type="button"
                  className="tb-btn tb-buy"
                  onClick={() => {
                    replayCtrlRef.current!.placeMarketOrder({ side: 'long', qtyScaled: 100, qtyScale: 2 });
                    setReplaySnap(replayCtrlRef.current!.getSnapshot(timeframe));
                    saveController.markDirty();
                  }}
                >
                  Buy
                </button>
                <button
                  type="button"
                  className="tb-btn tb-sell"
                  onClick={() => {
                    replayCtrlRef.current!.placeMarketOrder({ side: 'short', qtyScaled: 100, qtyScale: 2 });
                    setReplaySnap(replayCtrlRef.current!.getSnapshot(timeframe));
                    saveController.markDirty();
                  }}
                >
                  Sell
                </button>
                <button
                  type="button"
                  className="tb-btn"
                  disabled={!replaySnap.openPosition}
                  onClick={() => {
                    replayCtrlRef.current!.closePosition('Manual close');
                    setReplaySnap(replayCtrlRef.current!.getSnapshot(timeframe));
                    saveController.markDirty();
                  }}
                >
                  Flat
                </button>
                <input
                  className="bm-input"
                  placeholder="Bookmark note"
                  value={bookmarkLabel}
                  onChange={(e) => setBookmarkLabel(e.target.value)}
                />
                <button
                  type="button"
                  className="tb-btn"
                  onClick={() => {
                    replayCtrlRef.current!.addBookmark(bookmarkLabel || `Bar #${replaySnap.cursorIndex + 1}`);
                    setBookmarkLabel('');
                    setReplaySnap(replayCtrlRef.current!.getSnapshot(timeframe));
                    saveController.markDirty();
                  }}
                >
                  🔖 Pin
                </button>
                <button
                  type="button"
                  className={`tb-btn ${showBookmarks ? 'tb-active' : ''}`}
                  onClick={() => setShowBookmarks((v) => !v)}
                >
                  Pins ({replaySnap.bookmarks.length})
                </button>
                <span className="cost-strip" title="Explicit execution cost assumptions">
                  {inspectReplayCostPolicy(costs)} · PnL {formatScaledPrice(replaySnap.stats.realizedPnlScaled, activeDataset.priceScale)}
                  {replaySnap.openPosition && visibleCandles.length > 0
                    ? (() => {
                        const lastC = visibleCandles[visibleCandles.length - 1]!.close;
                        const uPnl =
                          replaySnap.openPosition.side === 'long'
                            ? lastC - replaySnap.openPosition.entryPriceScaled
                            : replaySnap.openPosition.entryPriceScaled - lastC;
                        return ` · ${replaySnap.openPosition.side.toUpperCase()} @ ${formatScaledPrice(replaySnap.openPosition.entryPriceScaled, activeDataset.priceScale)} (uPnL ${formatScaledPrice(uPnl, activeDataset.priceScale)})`;
                      })()
                    : ''}
                  {replaySnap.stats.ambiguousBarCount > 0 ? ` · ⚠ ${replaySnap.stats.ambiguousBarCount} SL-first` : ''}
                </span>
              </div>
              {showBookmarks ? (
                <div className="bm-strip">
                  {replaySnap.bookmarks.length === 0 ? (
                    <span className="muted">No bookmarks yet. Click Pin to save the exact bar.</span>
                  ) : (
                    replaySnap.bookmarks.map((bm) => (
                      <button
                        key={bm.id}
                        type="button"
                        className="tb-btn"
                        onClick={() => {
                          setReplaySnap(replayCtrlRef.current!.jumpToTimestamp(bm.cursor_ts_utc, timeframe));
                        }}
                      >
                        🔖 {bm.label}
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Pine-like Script Editor & Strategy Tester Drawer */}
          {pineOpen ? (
            <section className="pine-drawer" data-testid="pine-drawer">
              <div className="pine-header">
                <strong>Pine-like Script Editor &amp; Strategy Tester</strong>
                <button
                  type="button"
                  className="tb-btn"
                  title="Compile / update script (Ctrl+Enter)"
                  onClick={() => {
                    setPineCompileCount((c) => c + 1);
                    setPineConsoleOpen(true);
                  }}
                >
                  ▶ Run
                </button>
                <button
                  type="button"
                  className="tb-btn"
                  title="Open local .pine / .txt script (Ctrl+O)"
                  onClick={() => pineFileInputRef.current?.click()}
                >
                  Open
                </button>
                <button
                  type="button"
                  className={`tb-btn ${pineFindOpen ? 'tb-active' : ''}`}
                  title="Find / Replace (Ctrl+F / Ctrl+H)"
                  onClick={() => setPineFindOpen((v) => !v)}
                >
                  Find
                </button>
                <button
                  type="button"
                  className={`tb-btn ${pineConsoleOpen ? 'tb-active' : ''}`}
                  title="Toggle Console (Ctrl+`)"
                  onClick={() => setPineConsoleOpen((v) => !v)}
                >
                  Console
                </button>
                <button
                  type="button"
                  className={`tb-btn ${pineOptOpen ? 'tb-active' : ''}`}
                  title="Optimize fast/slow params (70% In-Sample / 30% Out-of-Sample)"
                  disabled={visibleCandles.length < 40}
                  onClick={() => {
                    const rows = optimizePineStrategy(pineSource, visibleCandles, costs);
                    setPineOptRows(rows);
                    setPineOptOpen(true);
                  }}
                >
                  Optimize
                </button>
                <input
                  ref={pineFileInputRef}
                  type="file"
                  accept=".pine,.txt,.js"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      void f.text().then((txt) => {
                        setPineSource(txt);
                        setPineCompileCount((c) => c + 1);
                        saveController.markDirty();
                      });
                    }
                    e.target.value = '';
                  }}
                />
                <span className="cost-strip">{inspectReplayCostPolicy(costs)}</span>
                {pineResult && !pineResult.audit.is_clean ? (
                  <span className="pill-amber">⚠ REPAINT RISK: {pineResult.audit.flags.join(', ')}</span>
                ) : (
                  <span className="pill-ok">✓ Clean Audit</span>
                )}
                <button type="button" className="tb-btn" onClick={() => setPineOpen(false)}>✕</button>
              </div>
              {pineFindOpen ? (
                <div className="pine-find-bar" data-testid="pine-find-bar">
                  <input
                    placeholder="Find…"
                    value={pineFindText}
                    onChange={(e) => setPineFindText(e.target.value)}
                  />
                  <input
                    placeholder="Replace with…"
                    value={pineReplaceText}
                    onChange={(e) => setPineReplaceText(e.target.value)}
                  />
                  <button
                    type="button"
                    className="tb-btn"
                    onClick={() => {
                      if (!pineFindText) return;
                      const next = pineSource.split(pineFindText).join(pineReplaceText);
                      setPineSource(next);
                      saveController.markDirty();
                    }}
                  >
                    Replace All
                  </button>
                  <button type="button" className="tb-btn" onClick={() => setPineFindOpen(false)}>×</button>
                </div>
              ) : null}
              <div className="pine-body">
                <textarea
                  ref={pineEditorRef}
                  className="pine-editor"
                  value={pineSource}
                  onChange={(e) => {
                    setPineSource(e.target.value);
                    saveController.markDirty();
                  }}
                  onKeyDown={(e) => {
                    const mod = e.ctrlKey || e.metaKey;
                    const k = e.key.toLowerCase();
                    if (mod && e.key === 'Enter') {
                      e.preventDefault();
                      setPineCompileCount((c) => c + 1);
                      setPineConsoleOpen(true);
                    } else if (mod && k === 'o') {
                      e.preventDefault();
                      pineFileInputRef.current?.click();
                    } else if (mod && (k === 'f' || k === 'h')) {
                      e.preventDefault();
                      setPineFindOpen(true);
                    } else if (mod && e.key === '/') {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const res = toggleLineComments(pineSource, el.selectionStart, el.selectionEnd);
                      setPineSource(res.text);
                      saveController.markDirty();
                      window.requestAnimationFrame(() => {
                        el.setSelectionRange(res.selStart, res.selEnd);
                      });
                    } else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const res = moveCurrentLine(pineSource, el.selectionStart, e.key === 'ArrowUp' ? -1 : 1);
                      setPineSource(res.text);
                      saveController.markDirty();
                      window.requestAnimationFrame(() => {
                        el.setSelectionRange(res.cursorPos, res.cursorPos);
                      });
                    }
                  }}
                />
                <div className="pine-stats">
                  {pineResult?.error ? (
                    <div className="strip strip-err">{pineResult.error}</div>
                  ) : pineResult ? (
                    <>
                      <div className="stat-row"><span>Trades</span><strong>{pineResult.metrics.tradeCount}</strong></div>
                      <div className="stat-row"><span>Win Rate</span><strong>{pineResult.metrics.winRatePct}%</strong></div>
                      <div className="stat-row"><span>Net PnL</span><strong>{formatScaledPrice(pineResult.metrics.netPnlScaled, activeDataset?.priceScale ?? 2)}</strong></div>
                      <div className="stat-row"><span>Profit Factor</span><strong>{pineResult.metrics.profitFactor ?? 'N/A'}</strong></div>
                      <div className="stat-row"><span>Max Drawdown</span><strong>{formatScaledPrice(pineResult.metrics.maxDrawdownScaled, activeDataset?.priceScale ?? 2)}</strong></div>
                      {pineResult.audit.notes.map((n, i) => (
                        <p key={i} className="warn-sm">⚠ {n}</p>
                      ))}
                      <div className="cost-edit">
                        <label>Spread pts <input type="number" min={0} value={costs.spread_points} onChange={(e) => setCosts((c) => ({ ...c, spread_points: Math.max(0, Number(e.target.value) || 0) }))} /></label>
                        <label>Slip pts <input type="number" min={0} value={costs.slippage_points} onChange={(e) => setCosts((c) => ({ ...c, slippage_points: Math.max(0, Number(e.target.value) || 0) }))} /></label>
                      </div>
                    </>
                  ) : (
                    <p className="muted">Fetch data or import CSV to evaluate scripts.</p>
                  )}
                </div>
              </div>
              {pineConsoleOpen ? (
                <div className="pine-console" data-testid="pine-console">
                  {pineResult?.error ? (
                    <div style={{ color: 'var(--err)' }}>[ERROR] {pineResult.error}</div>
                  ) : pineResult ? (
                    <>
                      <div style={{ color: 'var(--ok)' }}>
                        [COMPILE #{pineCompileCount}] OK — {pineResult.plots.length} plot(s), {pineResult.metrics.tradeCount} trade(s), audit={pineResult.audit.is_clean ? 'clean' : pineResult.audit.flags.join(',')}.
                      </div>
                      <div className="muted">Hash: {pineResult.audit.result_hash}</div>
                    </>
                  ) : (
                    <div className="muted">[CONSOLE] Ready. Load chart data and press Ctrl+Enter to evaluate.</div>
                  )}
                </div>
              ) : null}
              {pineOptOpen ? (
                <div className="pine-console" data-testid="pine-optimizer" style={{ maxHeight: 220 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                    <strong>Optimizer (70% IS / 30% OOS) &amp; Monte Carlo</strong>
                    <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                      <select
                        className="tb-select"
                        style={{ fontSize: 10, padding: '1px 4px' }}
                        value={sessionFilter}
                        onChange={(e) => setSessionFilter(e.target.value as SessionFilterId)}
                        title="Session filter for Monte Carlo backtest"
                      >
                        <option value="all">All Sessions</option>
                        <option value="asian">Asian (00–08 UTC)</option>
                        <option value="london">London (07–16 UTC)</option>
                        <option value="ny">New York (12–21 UTC)</option>
                        <option value="weekdays">Weekdays Only</option>
                      </select>
                      <button
                        type="button"
                        className="tb-btn tb-primary"
                        style={{ padding: '1px 6px', fontSize: 10 }}
                        data-testid="run-monte-carlo-btn"
                        disabled={!activeDataset || visibleCandles.length < 10}
                        onClick={() => {
                          if (!activeDataset) return;
                          const filtered = filterCandlesBySession(visibleCandles, sessionFilter);
                          const res = sessionFilter === 'all' ? pineResult : runPineScript('pine_mc', pineSource, filtered, costs);
                          const div = 10 ** activeDataset.priceScale;
                          const pnls = (res?.trades ?? []).map((t) => t.pnlScaled / div);
                          const mc = runMonteCarlo(pnls, chartSettings.overlays.accountBalance, 500, 42);
                          setMonteCarloRes(mc);
                          setNotice(`Monte Carlo (${mc.runs} runs, ${sessionFilter}): ${mc.tradeCount} trade(s), RoR ${mc.riskOfRuinPct}%.`);
                        }}
                      >
                        Run Monte Carlo (500)
                      </button>
                      <button type="button" className="tb-btn" style={{ padding: '0 5px', fontSize: 10 }} onClick={() => setPineOptOpen(false)}>×</button>
                    </div>
                  </div>
                  {monteCarloRes ? (
                    <div
                      data-testid="monte-carlo-summary"
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 8,
                        fontSize: 10,
                        padding: '4px 6px',
                        marginBottom: 6,
                        borderRadius: 4,
                        border: '1px solid var(--border)',
                        background: 'var(--bg-soft)',
                      }}
                    >
                      <span><strong>{monteCarloRes.runs}</strong> runs ({monteCarloRes.tradeCount} trades)</span>
                      <span>P5: <strong>${monteCarloRes.p5FinalEquity.toLocaleString()}</strong></span>
                      <span>P50: <strong>${monteCarloRes.p50FinalEquity.toLocaleString()}</strong></span>
                      <span>P95: <strong>${monteCarloRes.p95FinalEquity.toLocaleString()}</strong></span>
                      <span>Med DD: <strong>{monteCarloRes.medianMaxDrawdownPct}%</strong></span>
                      <span>Worst DD: <strong style={{ color: 'var(--err)' }}>{monteCarloRes.worstMaxDrawdownPct}%</strong></span>
                      <span>Risk of Ruin: <strong style={{ color: monteCarloRes.riskOfRuinPct > 5 ? 'var(--err)' : 'var(--ok)' }}>{monteCarloRes.riskOfRuinPct}%</strong></span>
                    </div>
                  ) : null}
                  {pineOptRows.length === 0 ? (
                    <div className="muted">Need ≥40 bars and fast/slow ta.ema/sma/wma assignments to optimize.</div>
                  ) : (
                    <table className="data-table" style={{ fontSize: 10 }}>
                      <thead>
                        <tr><th>Fast/Slow</th><th>IS PnL</th><th>IS WR</th><th>OOS PnL</th><th>OOS WR</th><th>Flag</th><th></th></tr>
                      </thead>
                      <tbody>
                        {pineOptRows.map((r) => (
                          <tr key={`${r.fast}_${r.slow}`}>
                            <td>{r.fast}/{r.slow}</td>
                            <td>{formatScaledPrice(r.isNetPnlScaled, activeDataset?.priceScale ?? 2)}</td>
                            <td>{r.isWinRate}%</td>
                            <td>{formatScaledPrice(r.oosNetPnlScaled, activeDataset?.priceScale ?? 2)}</td>
                            <td>{r.oosWinRate}%</td>
                            <td>{r.overfitWarning ? '⚠ Overfit' : 'OK'}</td>
                            <td>
                              <button
                                type="button"
                                className="tb-btn"
                                style={{ padding: '0 5px', fontSize: 10 }}
                                onClick={() => {
                                  setPineSource((s) => patchFastSlow(s, r.fast, r.slow));
                                  setPineCompileCount((c) => c + 1);
                                  saveController.markDirty();
                                }}
                              >
                                Apply
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ) : null}
            </section>
          ) : null}
        </main>

        {/* Right Docked Sidebar */}
        <aside className="right-bar">
          <nav className="side-tabs">
            {(['watchlist', 'indicators', 'drawings', 'alerts', 'data'] as SideTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                className={`side-tab ${sideTab === tab ? 'side-tab-active' : ''}`}
                onClick={() => setSideTab(tab)}
              >
                {tab === 'drawings' ? 'Tree' : tab[0]!.toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </nav>

          <div className="side-content">
            {sideTab === 'watchlist' ? (
              <>
                <div className="alert-add">
                  <input
                    className="bm-input"
                    style={{ width: 96 }}
                    placeholder="Symbol"
                    value={wlSymbolInput}
                    onChange={(e) => setWlSymbolInput(e.target.value)}
                  />
                  <input
                    className="bm-input"
                    style={{ width: 96 }}
                    placeholder="Venue"
                    value={wlVenueInput}
                    onChange={(e) => setWlVenueInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="tb-btn tb-primary"
                    onClick={() => {
                      const sym = wlSymbolInput.trim().toUpperCase();
                      const ven = wlVenueInput.trim() || 'binance_spot';
                      if (!sym) return;
                      if (!watchlist.some((w) => w.symbol === sym && w.venue === ven)) {
                        setWatchlist((prev) => [...prev, { venue: ven, symbol: sym }]);
                        saveController.markDirty();
                      }
                      setWlSymbolInput('');
                    }}
                  >
                    +
                  </button>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, fontSize: 11 }}>
                  <button
                    type="button"
                    className="tb-btn"
                    style={{ fontSize: 11, padding: '2px 7px' }}
                    title="Pick or create named watchlist (Ctrl+Alt+W, Shift+W to cycle)"
                    onClick={() => setWlPickerOpen(true)}
                  >
                    List: {activeWatchlistName} ▾
                  </button>
                  <button
                    type="button"
                    className="tb-btn"
                    style={{ fontSize: 11, padding: '2px 7px' }}
                    title="Open Screener (Ctrl+Shift+E)"
                    onClick={() => setScreenerOpen(true)}
                  >
                    Screener
                  </button>
                </div>
                {watchlist.map((w) => {
                  const ds = datasets.find((d) => d.symbol === w.symbol && d.venue === w.venue);
                  const prov: DirectProviderId =
                    w.venue === 'binance_spot'
                      ? 'binance_spot'
                      : w.venue === 'twelvedata'
                        ? 'twelvedata'
                        : w.venue === 'cryptohftdata'
                          ? 'cryptohftdata'
                          : 'dukascopy';
                  const isLoading = fetchingKey === `${prov}:${w.symbol}`;
                  const isFlagged = flaggedSymbols.has(w.symbol.toUpperCase());
                  return (
                    <button
                      key={`${w.venue}:${w.symbol}`}
                      type="button"
                      className={`wl-row ${activeDataset?.symbol === w.symbol ? 'wl-active' : ''}`}
                      disabled={isLoading}
                      onClick={() => {
                        if (ds) {
                          setActiveDatasetId(ds.id);
                          setReplayEnabled(false);
                          setPendingAnchors([]);
                          setSelectedDrawingId(null);
                          setPriceScaleInverted(false);
                          emitNav('reset');
                          if (prov === 'twelvedata' || prov === 'binance_spot') {
                            void handleDirectFetch({
                              provider: prov,
                              symbol: w.symbol,
                              timeframe,
                              basis: prov === 'twelvedata' ? 'mid' : 'last',
                              limit: 300,
                            });
                          }
                          return;
                        }
                        if (prov === 'twelvedata' && !twelvedataConfigured) {
                          setFetchError('TWELVEDATA_API_KEY is not configured in .env.local.');
                          setNotice('Set TWELVEDATA_API_KEY in .env.local to load Twelve Data symbols directly.');
                          return;
                        }
                        void handleDirectFetch({
                          provider: prov,
                          symbol: w.symbol,
                          timeframe: prov === 'dukascopy' ? '1m' : timeframe,
                          basis: prov === 'dukascopy' ? 'bid' : prov === 'twelvedata' ? 'mid' : 'last',
                          limit: 300,
                        });
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span
                          role="button"
                          aria-label={`Flag ${w.symbol}`}
                          style={{ color: isFlagged ? '#f59e0b' : 'var(--muted)', fontSize: 13 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleFlag(w.symbol);
                          }}
                        >
                          {isFlagged ? '★' : '☆'}
                        </span>
                        <div>
                          <strong>{w.symbol}</strong>
                          <div className="mono-dim">{w.venue}</div>
                        </div>
                      </div>
                      <span className={ds ? 'ok' : isLoading ? 'warn-sm' : 'muted'}>
                        {isLoading ? 'Loading…' : ds ? `${ds.importResult.candles.length} bars` : 'Load'}
                      </span>
                    </button>
                  );
                })}
              </>
            ) : null}

            {sideTab === 'indicators' ? (
              <div className="ind-list">
                <div className="tree-bulk-bar" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 5 }}>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <input
                      className="ds-input"
                      style={{ flex: 1, minWidth: 0, fontSize: 11 }}
                      placeholder="Template bundle name..."
                      value={indTplName}
                      onChange={(e) => setIndTplName(e.target.value)}
                    />
                    <button
                      type="button"
                      className="tb-btn tb-primary"
                      disabled={!indTplName.trim()}
                      onClick={() => {
                        const nm = indTplName.trim();
                        setIndicatorTemplates((prev) => ({
                          templates: [
                            ...prev.templates.filter((t) => t.name.toLowerCase() !== nm.toLowerCase()),
                            {
                              id: `itpl_${Date.now()}`,
                              name: nm,
                              enabledIndicators: [...enabledIndicators],
                              configs: { ...indicatorConfigs },
                            },
                          ],
                        }));
                        setIndTplName('');
                        saveController.markDirty();
                        setNotice(`Saved indicator template "${nm}".`);
                      }}
                    >
                      Save
                    </button>
                  </div>
                  {indicatorTemplates.templates.length > 0 ? (
                    <select
                      className="ds-select"
                      style={{ fontSize: 11 }}
                      defaultValue=""
                      onChange={(e) => {
                        const tpl = indicatorTemplates.templates.find((t) => t.id === e.target.value);
                        if (tpl) {
                          setEnabledIndicators(new Set(tpl.enabledIndicators));
                          setShowVolume(tpl.enabledIndicators.includes('Volume'));
                          setIndicatorConfigs(tpl.configs);
                          saveController.markDirty();
                          setNotice(`Applied indicator template "${tpl.name}".`);
                        }
                        e.target.value = '';
                      }}
                    >
                      <option value="">Apply indicator template…</option>
                      {indicatorTemplates.templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.enabledIndicators.length})
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
                {(() => {
                  const favInds = BUILTIN_INDICATOR_NAMES.filter((n) => favorites.indicators.includes(n));
                  const otherInds = BUILTIN_INDICATOR_NAMES.filter((n) => !favorites.indicators.includes(n));
                  const renderRow = (name: string) => {
                    const on = name === 'Volume' ? showVolume : enabledIndicators.has(name);
                    const isSub = (['RSI', 'MACD', 'ATR', 'Stochastic', 'ADX'] as const).includes(name as 'RSI');
                    const isFav = favorites.indicators.includes(name);
                    return (
                      <div key={name} className="ind-row" style={{ justifyContent: 'space-between', gap: 4 }}>
                        <button
                          type="button"
                          className={`cat-star-btn ${isFav ? 'cat-star-on' : ''}`}
                          title={isFav ? `Unpin ${name} from Favorites` : `Pin ${name} to Favorites`}
                          aria-label={isFav ? `Unstar ${name}` : `Star ${name}`}
                          data-testid={`star-ind-${name.toLowerCase().replace(/\s+/g, '-')}`}
                          onClick={() =>
                            setFavorites((prev) => ({
                              ...prev,
                              indicators: toggleFavoriteItem(prev.indicators, name),
                            }))
                          }
                        >
                          {isFav ? '★' : '☆'}
                        </button>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => {
                              if (name === 'Volume') setShowVolume((v) => !v);
                              setEnabledIndicators((prev) => {
                                const next = new Set(prev);
                                if (next.has(name)) next.delete(name);
                                else next.add(name);
                                return next;
                              });
                              saveController.markDirty();
                            }}
                          />
                          <span>{name}</span>
                          {isSub ? <span className="mono-dim">sub-pane</span> : null}
                        </label>
                        {name !== 'Volume' ? (
                          <button
                            type="button"
                            className="draw-float-btn"
                            style={{ height: 20, padding: '0 4px' }}
                            title={`${name} Settings (Inputs, Style, Visibility)`}
                            data-testid={`ind-settings-${name.toLowerCase().replace(/\s+/g, '-')}`}
                            onClick={() => setEditingIndicator(name)}
                          >
                            ⚙
                          </button>
                        ) : null}
                        {on ? (
                          <button
                            type="button"
                            className="draw-float-btn"
                            style={{ height: 20, padding: '0 4px' }}
                            title={`Remove ${name}`}
                            aria-label={`Remove ${name}`}
                            data-testid={`ind-remove-${name.toLowerCase().replace(/\s+/g, '-')}`}
                            onClick={() => {
                              if (name === 'Volume') setShowVolume(false);
                              setEnabledIndicators((prev) => {
                                const next = new Set(prev);
                                next.delete(name);
                                return next;
                              });
                              setIndicatorConfigs((prev) => {
                                if (!(name in prev)) return prev;
                                const next = { ...prev };
                                delete next[name];
                                return next;
                              });
                              saveController.markDirty();
                            }}
                          >
                            ✕
                          </button>
                        ) : null}
                      </div>
                    );
                  };
                  return (
                    <>
                      {favInds.length > 0 ? <h3 className="sub-h" style={{ marginTop: 4 }}>★ Favorites</h3> : null}
                      {favInds.map(renderRow)}
                      {favInds.length > 0 && otherInds.length > 0 ? <h3 className="sub-h" style={{ marginTop: 8 }}>All Indicators</h3> : null}
                      {otherInds.map(renderRow)}
                    </>
                  );
                })()}
              </div>
            ) : null}

            {sideTab === 'drawings' ? (
              <>
                {drawingError ? <div className="strip strip-err">{drawingError}</div> : null}
                {drawings.length > 0 ? (
                  <div className="tree-bulk-bar">
                    <button
                      type="button"
                      className="tb-btn"
                      onClick={() =>
                        setSelectedTreeIds((prev) =>
                          prev.size === drawings.length ? new Set() : new Set(drawings.map((d) => d.id)),
                        )
                      }
                    >
                      {selectedTreeIds.size === drawings.length ? 'None' : 'All'}
                    </button>
                    <span className="muted">{selectedTreeIds.size} sel</span>
                    <button
                      type="button"
                      className="tb-btn"
                      disabled={selectedTreeIds.size === 0}
                      onClick={() => pushDrawingMutation(bulkSetDrawingVisibility(drawings, selectedTreeIds, false))}
                    >
                      Hide
                    </button>
                    <button
                      type="button"
                      className="tb-btn"
                      disabled={selectedTreeIds.size === 0}
                      onClick={() => pushDrawingMutation(bulkSetDrawingVisibility(drawings, selectedTreeIds, true))}
                    >
                      Show
                    </button>
                    <button
                      type="button"
                      className="tb-btn"
                      disabled={selectedTreeIds.size === 0}
                      onClick={() => pushDrawingMutation(bulkSetDrawingLock(drawings, selectedTreeIds, true))}
                    >
                      Lock
                    </button>
                    <button
                      type="button"
                      className="tb-btn"
                      disabled={selectedTreeIds.size === 0}
                      onClick={() => pushDrawingMutation(bulkSetDrawingLock(drawings, selectedTreeIds, false))}
                    >
                      Unlock
                    </button>
                    <button
                      type="button"
                      className="tb-btn"
                      disabled={selectedTreeIds.size === 0}
                      onClick={() => {
                        const res = bulkDeleteDrawingsSafe(drawings, selectedTreeIds);
                        pushDrawingMutation(res.next);
                        setSelectedTreeIds(new Set());
                        if (res.blockedCount > 0) {
                          setDrawingError(`Deleted ${res.removedCount}; skipped ${res.blockedCount} locked drawing(s).`);
                        } else {
                          setDrawingError(null);
                        }
                      }}
                    >
                      Del
                    </button>
                  </div>
                ) : null}
                {drawings.length === 0 ? <p className="muted">No drawings yet. Pick a tool on the left bar.</p> : null}
                {[...drawings].reverse().map((d) => (
                  <div key={d.id} className={`tree-row ${selectedDrawingId === d.id ? 'wl-active' : ''}`}>
                    <div className="tree-row-left">
                      <input
                        type="checkbox"
                        checked={selectedTreeIds.has(d.id)}
                        aria-label={`Select ${d.label ?? d.kind}`}
                        onChange={(e) => {
                          setSelectedTreeIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(d.id);
                            else next.delete(d.id);
                            return next;
                          });
                        }}
                      />
                      {renamingDrawingId === d.id ? (
                        <input
                          className="tree-rename-input"
                          autoFocus
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          onBlur={() => {
                            pushDrawingMutation(renameDrawing(drawings, d.id, renameText.trim() || null));
                            setRenamingDrawingId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              pushDrawingMutation(renameDrawing(drawings, d.id, renameText.trim() || null));
                              setRenamingDrawingId(null);
                            } else if (e.key === 'Escape') {
                              setRenamingDrawingId(null);
                            }
                          }}
                        />
                      ) : (
                        <span
                          className="tree-row-name"
                          title="Click to select, double-click to rename"
                          onClick={() => setSelectedDrawingId(d.id)}
                          onDoubleClick={() => {
                            setRenamingDrawingId(d.id);
                            setRenameText(d.label ?? '');
                          }}
                        >
                          {d.label ? `${kindDisplayName(d.kind)}: ${d.label}` : kindDisplayName(d.kind)}
                        </span>
                      )}
                    </div>
                    <div className="tree-actions">
                      <button type="button" onClick={() => pushDrawingMutation(reorderDrawing(drawings, d.id, 'up'))} title="Bring forward"><ArrowUpIcon /></button>
                      <button type="button" onClick={() => pushDrawingMutation(reorderDrawing(drawings, d.id, 'down'))} title="Send backward"><ArrowDownIcon /></button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingDrawingId(d.id);
                          setRenameText(d.label ?? '');
                        }}
                        title="Rename"
                      >
                        <PencilIcon />
                      </button>
                      <button type="button" onClick={() => handleOpenDrawingSettings(d.id)} title="Settings"><SettingsGearIcon size={13} /></button>
                      <button type="button" onClick={() => pushDrawingMutation(toggleDrawingVisibility(drawings, d.id))} title="Toggle visibility">
                        {d.visible ? <EyeOpenIcon /> : <EyeOffIcon />}
                      </button>
                      <button type="button" onClick={() => pushDrawingMutation(toggleDrawingLock(drawings, d.id))} title="Toggle lock">
                        {d.locked ? <LockClosedIcon /> : <LockOpenIcon />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const res = deleteDrawingSafe(drawings, d.id);
                          if (!res.deleted) setDrawingError(res.blockedReason);
                          else {
                            pushDrawingMutation(res.next);
                            if (selectedDrawingId === d.id) setSelectedDrawingId(null);
                            setDrawingError(null);
                          }
                        }}
                        title="Delete"
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </div>
                ))}
              </>
            ) : null}

            {sideTab === 'alerts' ? (
              <>
                <div className="alert-add">
                  <input
                    className="bm-input"
                    style={{ width: 92 }}
                    placeholder="Price"
                    value={alertPriceInput}
                    onChange={(e) => setAlertPriceInput(e.target.value)}
                  />
                  <select className="tb-select" value={alertCondInput} onChange={(e) => setAlertCondInput(e.target.value as AlertRule['condition'])}>
                    <option value="cross_any">Cross</option>
                    <option value="cross_up">Cross Up</option>
                    <option value="cross_down">Cross Dn</option>
                    <option value="gt">&gt;</option>
                    <option value="lt">&lt;</option>
                  </select>
                  <button
                    type="button"
                    className="tb-btn tb-primary"
                    disabled={!activeDataset}
                    onClick={() => {
                      if (!activeDataset) return;
                      const num = Number(alertPriceInput);
                      if (!Number.isFinite(num)) return;
                      const scaled = Math.round(num * 10 ** activeDataset.priceScale);
                      setAlertRules((prev) => [
                        ...prev,
                        {
                          id: `al_${Date.now()}`,
                          venue: activeDataset.venue,
                          symbol: activeDataset.symbol,
                          timeframe,
                          source_kind: 'price',
                          condition: alertCondInput,
                          threshold_scaled: scaled,
                          price_scale: activeDataset.priceScale,
                          frequency: alertFreqInput,
                          enabled: true,
                          message: `${activeDataset.symbol} ${alertCondInput} ${alertPriceInput}`,
                        },
                      ]);
                      setAlertPriceInput('');
                      saveController.markDirty();
                    }}
                  >
                    + Add
                  </button>
                </div>
                <select className="tb-select" value={alertFreqInput} onChange={(e) => setAlertFreqInput(e.target.value as AlertRule['frequency'])}>
                  <option value="once_per_bar">Once per bar</option>
                  <option value="once">Only once</option>
                  <option value="every_tick">Every tick</option>
                </select>
                {alertRules.map((r) => (
                  <div key={r.id} className="tree-row">
                    <span>{r.message}</span>
                    <div className="tree-actions">
                      <span className="mono-dim">{r.frequency}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setAlertRules((prev) => prev.filter((x) => x.id !== r.id));
                          saveController.markDirty();
                        }}
                        title="Delete alert"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
                <h3 className="sub-h" style={{ marginTop: 10 }}>Webhook Delivery</h3>
                <div className="stat-row" data-testid="webhook-status-row">
                  <span>Telegram / Discord</span>
                  <strong>
                    {webhookStatus.telegramConfigured ? 'TG ✓' : 'TG —'} · {webhookStatus.discordConfigured ? 'DC ✓' : 'DC —'}
                  </strong>
                </div>
                <button
                  type="button"
                  className="tb-btn"
                  style={{ fontSize: 10, width: '100%', marginTop: 4 }}
                  data-testid="test-webhook-btn"
                  onClick={() => {
                    void fetch('/api/send-alert-webhook', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        message: `[Meridian Chart] Test alert${activeDataset ? ` (${activeDataset.symbol})` : ''}`,
                      }),
                    })
                      .then(async (r) => {
                        const txt = await r.text();
                        let msg = `HTTP ${r.status}`;
                        try {
                          const j = JSON.parse(txt) as { error?: string; sent?: string[] };
                          msg = j.error ?? (j.sent?.length ? `Sent via ${j.sent.join(', ')}` : msg);
                        } catch {
                          if (txt) msg = txt.slice(0, 120);
                        }
                        setNotice(`Webhook: ${msg}`);
                      })
                      .catch((err) => setNotice(`Webhook error: ${err instanceof Error ? err.message : String(err)}`));
                  }}
                >
                  Test Webhook
                </button>
                <h3 className="sub-h" style={{ marginTop: 10 }}>Audit Log</h3>
                {alertLogs.map((l) => (
                  <div key={l.uid} className="log-row">
                    <span className="pill-amber">{l.event.guardStatus}</span> {l.event.message}
                  </div>
                ))}
              </>
            ) : null}

            {sideTab === 'data' ? (
              <div className="data-health">
                <div className="stat-row"><span>SQLite IPC</span><strong>{storage?.connected ? 'Connected' : 'Offline (Browser)'}</strong></div>
                <div className="stat-row"><span>Ctrl+S Target</span><strong>{storage?.connected ? 'SQLite WAL' : 'localStorage'}</strong></div>
                <div className="stat-row"><span>Perf Guard</span><strong>{fpsText}</strong></div>
                {activeDataset ? (
                  <>
                    <div className="stat-row"><span>Venue</span><strong>{activeDataset.venue}</strong></div>
                    <div className="stat-row"><span>Basis</span><strong>{activeDataset.priceBasis.toUpperCase()}</strong></div>
                    <div className="stat-row"><span>Scale</span><strong>{activeDataset.priceScale} dp</strong></div>
                    <div className="stat-row"><span>Accepted Bars</span><strong>{activeDataset.importResult.candles.length}</strong></div>
                    <div className="stat-row"><span>Rejected Rows</span><strong>{activeDataset.importResult.rejectedRows.length}</strong></div>
                    <div className="stat-row"><span>Duplicates</span><strong>{activeDataset.importResult.duplicateCount}</strong></div>
                    <div className="stat-row"><span>Missing Gaps</span><strong>{visibleGaps.filter((g) => g.kind === 'MISSING_DATA_GAP').length}</strong></div>
                    <div className="stat-row"><span>Closed Sessions</span><strong>{visibleGaps.filter((g) => g.kind === 'EXPECTED_CLOSED_SESSION').length}</strong></div>
                    <div className="mono-dim wrap-all">Batch: {activeDataset.importResult.sourceBatchId}</div>
                    <div className="mono-dim wrap-all">Hash: {activeDataset.importResult.datasetHash}</div>
                    {activeDataset.importResult.rejectedRows.length > 0 ? (
                      <>
                        <h3 className="sub-h">Quarantined CSV Rows</h3>
                        {activeDataset.importResult.rejectedRows.slice(0, 6).map((r) => (
                          <div key={`${r.lineNumber}:${r.reason}`} className="log-row">
                            <strong>L{r.lineNumber}:</strong> {r.reason}
                          </div>
                        ))}
                      </>
                    ) : null}
                  </>
                ) : (
                  <p className="muted">No CSV imported yet. Zero invented prices.</p>
                )}

                <h3 className="sub-h" style={{ marginTop: 10 }}>Offline Cache (IndexedDB)</h3>
                <div className="stat-row"><span>Cached Datasets</span><strong>{cachedDatasetsList.length}</strong></div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 4 }}>
                  {cachedDatasetsList.slice(0, 6).map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      className="tb-btn"
                      style={{ fontSize: 10, justifyContent: 'space-between', display: 'flex' }}
                      onClick={() => {
                        ingestCsvText(c.csvText, {
                          venue: c.venue,
                          symbol: c.symbol,
                          timeframe: c.timeframe,
                          priceBasis: c.basis,
                          minScale: c.priceScale,
                          sourceLabel: `${c.venue} (offline cache)`,
                        });
                      }}
                    >
                      <span>{c.symbol} · {c.timeframe}</span>
                      <span>{c.barCount} bars</span>
                    </button>
                  ))}
                  {cachedDatasetsList.length > 0 ? (
                    <button
                      type="button"
                      className="tb-btn"
                      style={{ fontSize: 10 }}
                      onClick={() => {
                        void clearCachedDatasets().then(() => setCachedDatasetsList([]));
                        setNotice('Cleared local IndexedDB dataset cache.');
                      }}
                    >
                      Clear Offline Cache
                    </button>
                  ) : null}
                </div>

                <h3 className="sub-h" style={{ marginTop: 10 }}>Economic News CSV</h3>
                <div className="stat-row"><span>Loaded Events</span><strong>{newsEvents.length}</strong></div>
                <input
                  ref={newsFileInputRef}
                  type="file"
                  accept=".csv,.txt"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      void f.text().then((txt) => {
                        const res = parseNewsEventsCsv(txt);
                        setNewsEvents(res.events);
                        setNotice(`Loaded ${res.events.length} news events (${res.rejectedCount} rejected).`);
                      });
                    }
                    e.target.value = '';
                  }}
                />
                <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                  <button type="button" className="tb-btn" style={{ fontSize: 10, flex: 1 }} onClick={() => newsFileInputRef.current?.click()}>
                    Import News CSV
                  </button>
                  {newsEvents.length > 0 ? (
                    <button type="button" className="tb-btn" style={{ fontSize: 10 }} onClick={() => setNewsEvents([])}>Clear</button>
                  ) : null}
                </div>

                <h3 className="sub-h" style={{ marginTop: 10 }}>CryptoHFTData Derivatives</h3>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
                  {(['mark_price', 'open_interest', 'liquidations'] as const).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      className="tb-btn"
                      style={{ fontSize: 10 }}
                      onClick={() => {
                        const ex = 'binance_futures';
                        const sym = activeDataset?.symbol.replace('/', '') || 'BTCUSDT';
                        void fetchHistoricalDerivatives({ exchange: ex, symbol: sym, dataType: dt })
                          .then((res) => {
                            if (dt === 'liquidations') {
                              setLiquidations(res.points);
                              setChartSettings((cs) => ({ ...cs, overlays: { ...cs.overlays, showLiquidations: true } }));
                            } else {
                              setDerivativesPoints(res.points);
                              setChartSettings((cs) => ({ ...cs, overlays: { ...cs.overlays, showDerivativesPane: true } }));
                            }
                            setNotice(`Loaded ${res.points.length} ${dt} points from ${ex} (${sym}).`);
                          })
                          .catch((err) => setNotice(`Derivatives error: ${err instanceof Error ? err.message : String(err)}`));
                      }}
                    >
                      {dt === 'mark_price' ? 'Funding %' : dt === 'open_interest' ? 'OI' : 'Liquidations'}
                    </button>
                  ))}
                </div>

                <h3 className="sub-h" style={{ marginTop: 10 }}>Dual-Symbol Comparison &amp; Corr</h3>
                <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                  <input
                    className="bm-input"
                    style={{ flex: 1, fontSize: 10 }}
                    placeholder="EUR/USD or BTCUSDT"
                    value={compSymbol}
                    onChange={(e) => setCompSymbol(e.target.value)}
                  />
                  <button
                    type="button"
                    className="tb-btn tb-primary"
                    style={{ fontSize: 10 }}
                    onClick={() => {
                      const raw = compSymbol.trim().toUpperCase();
                      if (!raw) return;
                      const isCryptoPair = /^[A-Z]{2,6}USDT$/.test(raw);
                      const prov = isCryptoPair ? 'binance_spot' : twelvedataConfigured ? 'twelvedata' : 'binance_spot';
                      setCompStatus('Loading…');
                      void fetchCandlesDirect({
                        provider: prov,
                        symbol: raw,
                        timeframe,
                        basis: prov === 'twelvedata' ? 'mid' : 'last',
                        limit: 300,
                      })
                        .then((resp) => {
                          const scale = Math.max(resp.priceScale ?? 2, detectDecimalScale(resp.csv));
                          const volScale = detectVolumeScale(resp.csv);
                          const res = parseOhlcvCsv(resp.csv, {
                            venue: resp.venue,
                            symbol: resp.symbol,
                            timeframe: resp.timeframe,
                            priceBasis: resp.basis,
                            priceScale: scale,
                            volumeScale: volScale,
                            calendar: calendarForSymbol(resp.symbol),
                          });
                          if (res.candles.length === 0) {
                            setCompStatus('0 valid rows returned.');
                            return;
                          }
                          setCompDataset({
                            id: `comp_${resp.venue}_${resp.symbol}_${resp.timeframe}`,
                            venue: resp.venue,
                            symbol: resp.symbol,
                            baseTimeframe: resp.timeframe,
                            priceBasis: resp.basis,
                            priceScale: scale,
                            importResult: res,
                          });
                          setChartSettings((cs) => ({
                            ...cs,
                            overlays: {
                              ...cs.overlays,
                              showComparisonOverlay: true,
                              showCorrelationPane: true,
                            },
                          }));
                          setCompStatus(`${resp.symbol} (${res.candles.length} bars)`);
                          setNotice(`Loaded comparison overlay ${resp.symbol} (${res.candles.length} bars).`);
                        })
                        .catch((err) => setCompStatus(err instanceof Error ? err.message : String(err)));
                    }}
                  >
                    Load
                  </button>
                  {compDataset ? (
                    <button
                      type="button"
                      className="tb-btn"
                      style={{ fontSize: 10 }}
                      onClick={() => {
                        setCompDataset(null);
                        setCompStatus(null);
                      }}
                    >
                      Clear
                    </button>
                  ) : null}
                </div>
                {compStatus ? <div className="mono-dim" style={{ fontSize: 9.5, marginTop: 2 }}>{compStatus}</div> : null}

                <h3 className="sub-h" style={{ marginTop: 10 }}>
                  Pre-Trade Checklist ({checklistItems.length > 0 ? Math.round((checklistChecked.size / checklistItems.length) * 100) : 100}%)
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3, marginTop: 3 }}>
                  {checklistItems.map((item, i) => (
                    <label key={item} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 10.5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={checklistChecked.has(i)}
                        onChange={(e) => {
                          setChecklistChecked((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(i);
                            else next.delete(i);
                            return next;
                          });
                        }}
                      />
                      <span>{item}</span>
                    </label>
                  ))}
                </div>

                {paperOrders.length > 0 ? (
                  <>
                    <h3 className="sub-h" style={{ marginTop: 10 }}>Open Paper Orders ({paperOrders.length})</h3>
                    {paperOrders.map((o) => (
                      <div key={o.id} className="tree-row" style={{ fontSize: 10 }}>
                        <span>
                          {o.side.toUpperCase()} {o.symbol} @ {formatScaledPrice(o.priceScaled, activeDataset?.priceScale ?? 2)}
                        </span>
                        <div className="tree-actions">
                          <button
                            type="button"
                            className="tb-btn"
                            style={{ fontSize: 9.5, padding: '1px 5px' }}
                            title="Move Stop Loss to Break-Even (including fees/slippage)"
                            onClick={() => {
                              setPaperOrders((prev) =>
                                prev.map((x) => (x.id === o.id ? moveOrderToBreakEven(x, costs) : x)),
                              );
                              setNotice(`Moved ${o.symbol} SL to break-even (costs adjusted).`);
                            }}
                          >
                            BE
                          </button>
                          <button
                            type="button"
                            title="Cancel order"
                            onClick={() => setPaperOrders((prev) => prev.filter((x) => x.id !== o.id))}
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </>
                ) : null}

                {replayPaperClosed.length > 0 ? (
                  <>
                    <h3 className="sub-h" style={{ marginTop: 10 }}>Replay Paper Trades ({replayPaperClosed.length})</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <button
                        type="button"
                        className="tb-btn tb-primary"
                        style={{ fontSize: 11, width: '100%' }}
                        onClick={() => {
                          syncReplayTradesToJournal(replayPaperClosed);
                          setReplayPaperClosed([]);
                        }}
                      >
                        Sync {replayPaperClosed.length} Closed → Journal
                      </button>
                      <button
                        type="button"
                        className="tb-btn"
                        style={{ fontSize: 10.5, width: '100%' }}
                        data-testid="export-html-report-btn"
                        onClick={() => {
                          const html = buildReplayHtmlReport({
                            symbol: activeDataset?.symbol ?? 'UNKNOWN',
                            timeframe,
                            priceScale: activeDataset?.priceScale ?? 2,
                            trades: replayPaperClosed,
                            snapshots: replayTradeSnapshots,
                            ...(chartSettings.overlays.showPropSimulator ? { propStatus } : {}),
                          });
                          const blob = new Blob([html], { type: 'text/html' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `meridian_replay_report_${(activeDataset?.symbol ?? 'session').replace(/[^A-Za-z0-9_-]/g, '_')}.html`;
                          a.click();
                          URL.revokeObjectURL(url);
                          setNotice(`Exported annotated HTML Replay report (${replayPaperClosed.length} trades).`);
                        }}
                      >
                        Export HTML Report
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>
        </aside>
      </div>

      {/* Optional Import CSV Modal */}
      {importOpen ? (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h2>Import Historical Data (Dukascopy FX/Gold &amp; Crypto CSV)</h2>
            <p className="side-note">Accepts Dukascopy exports (<code>Gmt time,Open,High,Low,Close,Volume</code> with <code>DD.MM.YYYY</code>) or standard comma/semicolon/tab OHLCV CSVs. Zero invented data.</p>
            <div className="form-grid">
              <label>Dukascopy Forex Preset
                <select
                  value={impVenue === DUKASCOPY_VENUE && DUKASCOPY_INSTRUMENTS.some((i) => i.symbol === impSymbol) ? impSymbol : ''}
                  onChange={(e) => {
                    const sym = e.target.value;
                    if (!sym) return;
                    setImpVenue(DUKASCOPY_VENUE);
                    setImpSymbol(sym);
                    setImpScale(dukascopyScaleForSymbol(sym));
                    setImpBasis('bid');
                    setImpTf('1m');
                  }}
                >
                  <option value="">Custom…</option>
                  {DUKASCOPY_INSTRUMENTS.map((inst) => (
                    <option key={inst.symbol} value={inst.symbol}>
                      {inst.symbol} — {inst.label} ({inst.priceScale} dp)
                    </option>
                  ))}
                </select>
              </label>
              <label>Venue <input value={impVenue} onChange={(e) => setImpVenue(e.target.value)} /></label>
              <label>Symbol <input value={impSymbol} onChange={(e) => setImpSymbol(e.target.value)} /></label>
              <label>Timeframe
                <select value={impTf} onChange={(e) => setImpTf(e.target.value as Timeframe)}>
                  {TIMEFRAMES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
              <label>Price Basis
                <select value={impBasis} onChange={(e) => setImpBasis(e.target.value as PriceBasis)}>
                  <option value="bid">bid</option>
                  <option value="ask">ask</option>
                  <option value="mid">mid</option>
                  <option value="last">last</option>
                </select>
              </label>
              <label>Price Scale (min decimals)
                <input type="number" min={0} max={8} value={impScale} onChange={(e) => setImpScale(Math.max(0, Math.min(8, Number(e.target.value) || 0)))} />
              </label>
            </div>
            {impVenue === DUKASCOPY_VENUE ? (
              <div className="log-row">
                <div className="mono-dim" style={{ marginBottom: 4 }}>Fetch real Dukascopy 1m {impBasis.toUpperCase()} data locally:</div>
                <code className="wrap-all">
                  {buildDukascopyFetchCommand(impSymbol, '2026-12-14', '2026-12-18', impBasis === 'ask' ? 'ASK' : 'BID')}
                </code>
              </div>
            ) : null}
            <input
              type="file"
              accept=".csv,.tsv,.txt,text/csv"
              className="file-input"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleCsvFile(f);
              }}
            />
            {impError ? <div className="strip strip-err">{impError}</div> : null}
            {impRejectSample.length > 0 ? (
              <div className="log-row">
                {impRejectSample.map((s, i) => <div key={i}>{s}</div>)}
              </div>
            ) : null}
            <div className="modal-actions">
              <button type="button" className="tb-btn" onClick={() => setImportOpen(false)}>Cancel</button>
            </div>
          </div>
        </div>
      ) : null}

      {settingsDrawing ? (
        <DrawingSettingsModal
          drawing={settingsDrawing}
          theme={theme}
          priceScale={activeDataset?.priceScale ?? 2}
          onApplyLive={(nextStyle, nextAnchors, nextLabel) => {
            setDrawings((prev) =>
              updateDrawingAnchors(
                updateDrawingStyle(prev, settingsDrawing.id, nextStyle, nextLabel),
                settingsDrawing.id,
                nextAnchors,
              ),
            );
          }}
          onCancel={handleCancelDrawingSettings}
          onClose={handleCommitDrawingSettings}
          onSetDefaultTemplate={(st) => handleSetDefaultDrawingTemplate(settingsDrawing.kind, st)}
        />
      ) : null}

      {chartSettingsOpen ? (
        <ChartSettingsModal
          settings={chartSettings}
          theme={theme}
          templates={chartTemplates}
          onApplyLive={(next) => setChartSettings(next)}
          onCancel={handleCancelChartSettings}
          onClose={handleCommitChartSettings}
          onSaveTemplate={handleSaveChartTemplate}
          onOpenThemeStudio={() => setThemeStudioOpen(true)}
        />
      ) : null}

      {themeStudioOpen ? (
        <ThemeStudioModal
          store={themeStore}
          onChangeStore={(next) => {
            setThemeStore(next);
            saveController.markDirty();
          }}
          onApplyPreset={handleApplyThemePreset}
          onClose={() => setThemeStudioOpen(false)}
        />
      ) : null}

      {editingIndicator ? (() => {
        const clone = indicatorClones.find((c) => c.key === editingIndicator);
        const baseName = clone?.baseName ?? editingIndicator;
        return (
          <IndicatorSettingsModal
            name={clone ? `${baseName} (Copy)` : baseName}
            config={indicatorConfigs[editingIndicator] ?? defaultIndicatorConfig(baseName)}
            onApply={(next) => {
              setIndicatorConfigs((prev) => ({ ...prev, [editingIndicator]: next }));
              saveController.markDirty();
            }}
            onClose={() => setEditingIndicator(null)}
          />
        );
      })() : null}

      {quickSearchOpen ? (
        <QuickSearchModal
          commands={[
            ...TRADINGVIEW_HOTKEYS.filter((h) => h.commandId).map((h): CommandItem => ({
              id: h.id,
              label: h.description,
              category: h.category,
              hint: h.keys,
              run: () => handleRunShortcutCommand(h.commandId!),
            })),
            ...TIMEFRAMES.map((tf): CommandItem => ({
              id: `tf_${tf}`,
              label: `Switch Timeframe → ${tf}`,
              category: 'Timeframes',
              run: () => setTimeframe(tf),
            })),
            {
              id: 'toggle_theme_cmd',
              label: `Switch Theme → ${theme === 'dark' ? 'Light' : 'Dark'}`,
              category: 'Appearance',
              run: handleToggleTheme,
            },
            {
              id: 'open_theme_studio_cmd',
              label: 'Open Theme Studio (15 Editable Themes)',
              category: 'Appearance',
              run: () => setThemeStudioOpen(true),
            },
            {
              id: 'open_journal_cmd',
              label: 'Open Trading Journal & Analytics',
              category: 'Workspace',
              run: () => setAppMode('journal'),
            },
            {
              id: 'open_symbol_search_cmd',
              label: 'Switch Symbol (Direct API)',
              category: 'Data',
              run: () => setSymbolSearchQuery(''),
            },
            {
              id: 'toggle_mtf_matrix_cmd',
              label: `Toggle MTF Trend Matrix (${chartSettings.overlays.showMtfMatrix ? 'ON' : 'OFF'})`,
              category: 'Power Tools',
              run: () => {
                setChartSettings((cs) => ({
                  ...cs,
                  overlays: { ...cs.overlays, showMtfMatrix: !cs.overlays.showMtfMatrix },
                }));
                saveController.markDirty();
              },
            },
            {
              id: 'toggle_prop_sim_cmd',
              label: `Toggle Prop-Firm Simulator (${chartSettings.overlays.showPropSimulator ? 'ON' : 'OFF'})`,
              category: 'Power Tools',
              run: () => {
                setChartSettings((cs) => ({
                  ...cs,
                  overlays: { ...cs.overlays, showPropSimulator: !cs.overlays.showPropSimulator },
                }));
                saveController.markDirty();
              },
            },
          ]}
          onClose={() => setQuickSearchOpen(false)}
        />
      ) : null}

      {symbolSearchQuery !== null ? (
        <SymbolSearchModal
          initialQuery={symbolSearchQuery}
          options={[
            ...datasets.map((d): SymbolSearchOption => ({
              symbol: d.symbol,
              venue: d.venue,
              label: `Loaded (${d.baseTimeframe})`,
              loadedBars: d.importResult.candles.length,
            })),
            ...(twelvedataConfigured
              ? (['XAU/USD', 'EUR/USD', 'GBP/USD', 'USD/JPY', 'BTC/USD', 'ETH/USD', 'AAPL', 'NVDA'] as const).map((s): SymbolSearchOption => ({
                  symbol: s,
                  venue: 'twelvedata',
                  label: 'Twelve Data (Direct API Key)',
                  provider: 'twelvedata',
                }))
              : []),
            ...(['BTCUSDT', 'ETHUSDT', 'SOLUSDT'] as const).filter(
              (s) => !datasets.some((d) => d.symbol === s && d.venue === 'binance_spot'),
            ).map((s): SymbolSearchOption => ({
              symbol: s,
              venue: 'binance_spot',
              label: 'Binance Spot Crypto',
              provider: 'binance_spot',
            })),
            ...(cryptohftdataConfigured
              ? (['BTCUSDT', 'ETHUSDT', 'SOLUSDT'] as const).map((s): SymbolSearchOption => ({
                  symbol: s,
                  venue: 'cryptohftdata',
                  label: 'CryptoHFTData Tick Order Flow',
                  provider: 'cryptohftdata',
                }))
              : []),
            ...DUKASCOPY_INSTRUMENTS.filter(
              (inst) => !datasets.some((d) => d.symbol === inst.symbol && d.venue === DUKASCOPY_VENUE),
            ).map((inst): SymbolSearchOption => ({
              symbol: inst.symbol,
              venue: DUKASCOPY_VENUE,
              label: inst.label,
              provider: 'dukascopy',
            })),
          ]}
          onSelect={(opt) => {
            const loaded = datasets.find((d) => d.symbol === opt.symbol && d.venue === opt.venue);
            if (loaded) {
              setActiveDatasetId(loaded.id);
              setReplayEnabled(false);
              setPendingAnchors([]);
              setSelectedDrawingId(null);
              setPriceScaleInverted(false);
              emitNav('reset');
              if (loaded.venue === 'twelvedata' || loaded.venue === 'binance_spot') {
                void handleDirectFetch({
                  provider: loaded.venue,
                  symbol: loaded.symbol,
                  timeframe,
                  basis: loaded.venue === 'twelvedata' ? 'mid' : 'last',
                  limit: 300,
                });
              }
              return;
            }
            if (opt.provider) {
              void handleDirectFetch({
                provider: opt.provider,
                symbol: opt.symbol,
                timeframe: opt.provider === 'dukascopy' ? '1m' : timeframe,
                basis: opt.provider === 'dukascopy' ? 'bid' : opt.provider === 'twelvedata' ? 'mid' : 'last',
                limit: 300,
              });
            }
          }}
          onClose={() => setSymbolSearchQuery(null)}
        />
      ) : null}

      {intervalJumpVal !== null ? (
        <IntervalJumpModal
          initialValue={intervalJumpVal}
          onSelect={(tf) => handleSwitchTimeframe(tf)}
          onClose={() => setIntervalJumpVal(null)}
        />
      ) : null}

      {gotoDateOpen && visibleCandles.length > 0 ? (
        <GoToDateModal
          defaultDateIso={new Date(visibleCandles[Math.floor(visibleCandles.length / 2)]!.open_time_utc).toISOString()}
          minDateIso={new Date(visibleCandles[0]!.open_time_utc).toISOString()}
          maxDateIso={new Date(visibleCandles[visibleCandles.length - 1]!.open_time_utc).toISOString()}
          onJump={(utcTsMs) => {
            if (replayEnabled && replayCtrlRef.current) {
              setReplaySnap(replayCtrlRef.current.jumpToTimestamp(utcTsMs, timeframe));
            }
            emitNav('goto_ts', undefined, utcTsMs);
          }}
          onClose={() => setGotoDateOpen(false)}
        />
      ) : null}

      {symbolNoteOpen ? (
        <SymbolNoteModal
          symbol={activeDataset?.symbol ?? 'GLOBAL'}
          initialNote={symbolNotes[activeDataset?.symbol ?? 'GLOBAL'] ?? ''}
          onSaveNote={(txt) => {
            const key = activeDataset?.symbol ?? 'GLOBAL';
            setSymbolNotes((prev) => ({ ...prev, [key]: txt }));
            setNotice(`Saved note for ${key}.`);
          }}
          onAddCallout={(txt) => {
            const last = visibleCandles[visibleCandles.length - 1];
            if (!last || !activeDataset) return;
            const d = createDrawing({
              id: `dr_note_${Date.now()}`,
              kind: 'text_callout',
              venue: activeDataset.venue,
              symbol: activeDataset.symbol,
              anchors: [{ utc_ts: last.open_time_utc, scaled_price: last.high, price_scale: activeDataset.priceScale }],
              label: txt.slice(0, 60),
            });
            pushDrawingMutation([...drawings, d]);
          }}
          onClose={() => setSymbolNoteOpen(false)}
        />
      ) : null}

      {loadLayoutOpen ? (
        <LoadLayoutModal
          templates={chartTemplates.templates}
          onApplyTemplate={(tpl) => {
            setChartSettings(tpl.settings);
            saveController.markDirty();
            setNotice(`Applied chart template "${tpl.name}".`);
          }}
          onRestoreBackup={() => backupInputRef.current?.click()}
          onClose={() => setLoadLayoutOpen(false)}
        />
      ) : null}

      {wlPickerOpen ? (
        <WatchlistPickerModal
          names={Object.keys(namedWatchlists)}
          activeName={activeWatchlistName}
          activeSymbol={activeDataset?.symbol ?? null}
          onSelectList={handleSwitchNamedWatchlist}
          onCreateList={(name) => {
            setNamedWatchlists((prev) => ({ ...prev, [name]: [] }));
            setActiveWatchlistName(name);
            setWatchlist([]);
          }}
          onAddSymbolToList={(name) => {
            if (!activeDataset) return;
            setNamedWatchlists((prev) => {
              const list = prev[name] ?? [];
              if (list.some((x) => x.symbol === activeDataset.symbol && x.venue === activeDataset.venue)) return prev;
              const next = [...list, { venue: activeDataset.venue, symbol: activeDataset.symbol }];
              if (name === activeWatchlistName) setWatchlist(next);
              return { ...prev, [name]: next };
            });
            setNotice(`Added ${activeDataset.symbol} to "${name}".`);
          }}
          onClose={() => setWlPickerOpen(false)}
        />
      ) : null}

      {screenerOpen ? (
        <ScreenerModal
          rows={datasets.map((d): ScreenerRow => {
            const c = d.importResult.candles;
            const first = c[0];
            const last = c[c.length - 1];
            const changePct = first && last && first.open !== 0 ? ((last.close - first.open) / Math.abs(first.open)) * 100 : null;
            let hi = -Infinity;
            let lo = Infinity;
            let vol = 0;
            let hasVol = false;
            for (const bar of c) {
              if (bar.high > hi) hi = bar.high;
              if (bar.low < lo) lo = bar.low;
              if (bar.volume !== null) { vol += bar.volume; hasVol = true; }
            }
            const rangePct = Number.isFinite(hi) && Number.isFinite(lo) && lo > 0 ? ((hi - lo) / lo) * 100 : null;
            return {
              id: d.id,
              symbol: d.symbol,
              venue: d.venue,
              bars: c.length,
              lastCloseFormatted: last ? formatScaledPrice(last.close, d.priceScale) : '—',
              changePct,
              rangePct,
              volumeTotal: hasVol ? Math.round(vol) : null,
              flagged: flaggedSymbols.has(d.symbol.toUpperCase()),
              isActive: activeDataset?.id === d.id,
            };
          })}
          onSelectRow={(id) => setActiveDatasetId(id)}
          onToggleFlag={handleToggleFlag}
          onClose={() => setScreenerOpen(false)}
        />
      ) : null}

      {orderPanelOpen ? (
        <OrderPanelDrawer
          symbol={activeDataset?.symbol ?? 'NO_SYMBOL'}
          priceScale={activeDataset?.priceScale ?? 2}
          currentPriceScaled={visibleCandles[visibleCandles.length - 1]?.close ?? null}
          presetSide={orderPresetSide}
          presetType={orderPresetType}
          oneClick={oneClickTrading}
          onToggleOneClick={() => setOneClickTrading((v) => !v)}
          orders={paperOrders}
          riskBalance={chartSettings.overlays.accountBalance}
          riskPercent={chartSettings.overlays.riskPercent}
          defaultLeverage={chartSettings.overlays.defaultLeverage}
          onSubmitOrder={handlePlacePaperOrder}
          onCancelOrder={(id) => setPaperOrders((prev) => prev.filter((o) => o.id !== id))}
          onClose={() => setOrderPanelOpen(false)}
        />
      ) : null}

      {domOpen ? (
        <DomLadderDrawer
          symbol={activeDataset?.symbol ?? 'NO_SYMBOL'}
          priceScale={activeDataset?.priceScale ?? 2}
          currentPriceScaled={visibleCandles[visibleCandles.length - 1]?.close ?? null}
          centerNonce={domCenterNonce}
          l2Bids={l2Snapshot?.bids ?? []}
          l2Asks={l2Snapshot?.asks ?? []}
          l2Status={l2Status}
          onLoadL2={() => {
            const sym = activeDataset?.symbol.replace('/', '') || 'BTCUSDT';
            const ex = 'binance_spot';
            setL2Status('Loading L2 snapshot…');
            void fetchHistoricalOrderBook({ exchange: ex, symbol: sym })
              .then((snap) => {
                setL2Snapshot(snap);
                setL2Status(`Loaded ${snap.bids.length}B/${snap.asks.length}A (${snap.date}T${snap.hour}Z)`);
              })
              .catch((err) => setL2Status(err instanceof Error ? err.message : String(err)));
          }}
          onStopOrder={(side, priceScaled) => {
            if (!activeDataset) return;
            handlePlacePaperOrder({
              symbol: activeDataset.symbol,
              side,
              type: 'stop',
              priceScaled,
              slScaled: null,
              tpScaled: null,
              qty: 1,
            });
          }}
          onClose={() => setDomOpen(false)}
        />
      ) : null}

      {hotkeysHelpOpen ? (
        <HotkeysHelpModal
          onRunCommand={handleRunShortcutCommand}
          onClose={() => setHotkeysHelpOpen(false)}
        />
      ) : null}

      {chartSettings.overlays.showMtfMatrix && mtfRows.length > 0 ? (
        <MtfMatrixWidget
          rows={mtfRows}
          onClose={() => {
            setChartSettings((cs) => ({
              ...cs,
              overlays: { ...cs.overlays, showMtfMatrix: false },
            }));
            saveController.markDirty();
          }}
        />
      ) : null}

      {chartSettings.overlays.showPropSimulator ? (
        <PropSimulatorWidget
          config={propConfig}
          status={propStatus}
          onChangeConfig={setPropConfig}
          onClose={() => {
            setChartSettings((cs) => ({
              ...cs,
              overlays: { ...cs.overlays, showPropSimulator: false },
            }));
            saveController.markDirty();
          }}
        />
      ) : null}

      {reviewTrade ? (
        <PostTradeReviewCard
          trade={reviewTrade}
          priceScale={activeDataset?.priceScale ?? 2}
          snapshotDataUrl={replayTradeSnapshots[reviewTrade.id]}
          onSaveToJournal={(updated) => {
            setReplayPaperClosed((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
            syncReplayTradesToJournal([updated]);
            setReviewTrade(null);
          }}
          onDismiss={() => setReviewTrade(null)}
        />
      ) : null}

      {chartSettings.overlays.showMobileQuickBar ? (
        <MobileQuickBar
          magnetEnabled={magnetEnabled}
          drawingsHidden={drawingsHidden}
          replayEnabled={replayEnabled}
          onToggleMagnet={() => setMagnetEnabled((v) => !v)}
          onToggleHideDrawings={() => setDrawingsHidden((v) => !v)}
          onStepReplay={() => {
            if (!replayCtrlRef.current) return;
            const next = replayCtrlRef.current.stepForward(timeframe);
            setReplaySnap(next);
            evaluateReplayAlerts(next);
            saveController.markDirty();
          }}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onOpenThemes={() => setThemeStudioOpen(true)}
        />
      ) : null}

      <div className="mobile-essential-bar" data-testid="mobile-essential-bar">
        <button type="button" onClick={() => setSymbolSearchQuery('')}>Symbol</button>
        <button type="button" onClick={() => setTfMenuOpen((v) => !v)}>{timeframe}</button>
        <button type="button" onClick={() => setStyleMenuOpen((v) => !v)}>Style</button>
        <button type="button" onClick={() => setSideTab('indicators')}>Fx</button>
        <button type="button" onClick={() => setSideTab('drawings')}>Tree</button>
      </div>
    </div>
  );
}
