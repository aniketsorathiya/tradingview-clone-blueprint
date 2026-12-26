import { useEffect, useRef, useState } from 'react';
import type { CandleRecord, CoordinateAnchor, DrawingKind, DrawingObject, GapSegment, Timeframe } from '../../contracts';
import { formatScaledPrice } from '../../contracts';
import { isDrawingVisibleForTimeframe, parseDrawingStyle, type ThemeMode } from '../drawing_tools/drawingSettings';
import type { OrderFlowBar } from '../data_layer/directProvider';
import {
  renderChartCanvas,
  type ChartAlertLine,
  type ChartLiquidationMarker,
  type ChartPaperOrderLine,
  type ChartSeriesStyle,
  type ChartTradeMarker,
  type DrawingPreview,
  type IndicatorPlotLine,
} from './canvasRenderer';
import type { ChartSettings } from './chartSettings';
import type { ChartThemePreset } from './chartThemes';
import type { AlignedComparisonPoint } from './correlationEngine';
import { IndicatorLegendBar, type IndicatorLegendBarProps } from './IndicatorLegendBar';
import type { EconomicNewsEvent } from './newsEvents';
import {
  barIndexToTime,
  barIndexToX,
  computePriceBounds,
  computeVisibleRange,
  getAxisHitZone,
  panPriceBounds,
  priceToY,
  timeToBarIndex,
  xToBarIndex,
  yToPrice,
  zoomBarSpacing,
  zoomPriceBounds,
  type AxisHitZone,
  type ChartViewport,
  type PlotRect,
} from './scales';

export interface ChartNavCommand {
  kind: 'pan' | 'jump_edge' | 'zoom' | 'reset' | 'goto_ts';
  delta?: number;
  ts?: number;
  nonce: number;
}

interface ChartPaneProps {
  paneId: string;
  isFocused: boolean;
  onFocus: () => void;
  candles: readonly CandleRecord[];
  gaps: readonly GapSegment[];
  priceScale: number;
  style: ChartSeriesStyle;
  priceScaleMode: ChartViewport['priceScaleMode'];
  priceScaleInverted?: boolean;
  indicators: readonly IndicatorPlotLine[];
  drawings: readonly DrawingObject[];
  drawingsHidden?: boolean;
  selectedDrawingId: string | null;
  activeTool: DrawingKind | 'cursor';
  cursorMode?: string;
  magnetSnapIndicators?: boolean;
  indicatorsHidden?: boolean;
  ordersHidden?: boolean;
  onEraseDrawing?: (drawingId: string) => void;
  indicatorLegend?: IndicatorLegendBarProps;
  pendingAnchors: readonly CoordinateAnchor[];
  magnetEnabled: boolean;
  ctrlHeld?: boolean;
  shiftHeld?: boolean;
  replayMode: boolean;
  venueLabel: string;
  symbolLabel: string;
  priceBasisLabel: string;
  showVolume: boolean;
  theme?: ThemeMode;
  activeTheme?: ChartThemePreset | null;
  timeframe?: Timeframe;
  chartSettings?: ChartSettings;
  alertLines?: readonly ChartAlertLine[];
  paperOrderLines?: readonly ChartPaperOrderLine[];
  comparisonPoints?: readonly AlignedComparisonPoint[];
  comparisonLabel?: string;
  blindMode?: boolean;
  onDragOrderLine?: (orderId: string, field: ChartPaperOrderLine['field'], nextPriceScaled: number) => void;
  onDragAlertLine?: (alertId: string, nextPriceScaled: number) => void;
  orderFlow?: readonly OrderFlowBar[];
  newsEvents?: readonly EconomicNewsEvent[];
  replayTradeMarkers?: readonly ChartTradeMarker[];
  liquidations?: readonly ChartLiquidationMarker[];
  paneTimeframe?: Timeframe;
  onChangePaneTimeframe?: (tf: Timeframe) => void;
  onMoveDrawingAnchors?: (drawingId: string, nextAnchors: CoordinateAnchor[], commit: boolean, clone: boolean) => void;
  onPlaceAnchor?: (anchor: CoordinateAnchor, completeTool: DrawingKind) => void;
  onCommitBrush?: (anchors: CoordinateAnchor[]) => void;
  onSelectDrawing?: (drawingId: string | null) => void;
  onCtrlSelectDrawing?: (drawingId: string) => void;
  onShiftClickMeasure?: (anchor: CoordinateAnchor) => void;
  onAltClickPane?: () => void;
  canMaximize?: boolean;
  onToggleMaximize?: () => void;
  onOpenChartSettings?: () => void;
  onToggleTheme?: () => void;
  onFrameTime?: (ms: number) => void;
  rangeRequest?: { bars: number | 'all'; nonce: number } | null;
  navCommand?: ChartNavCommand | null;
  externalCrosshair?: { xRatio: number; yRatio: number } | null;
  onCrosshairMove?: (pos: { xRatio: number; yRatio: number } | null) => void;
}

export function ChartPane(props: ChartPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const plotRef = useRef<PlotRect | null>(null);
  const lineDragRef = useRef<
    | { kind: 'order'; orderId: string; field: ChartPaperOrderLine['field']; pointerId: number }
    | { kind: 'alert'; alertId: string; pointerId: number }
    | null
  >(null);
  const dragRef = useRef<{
    mode: AxisHitZone;
    pointerId: number;
    x: number;
    y: number;
    startRightOffset: number;
    startBarSpacingPx: number;
    startPriceMin: number;
    startPriceMax: number;
    wasManualPrice: boolean;
    moved: boolean;
  } | null>(null);
  const touchPointsRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ startDist: number; startBarSpacingPx: number } | null>(null);
  const lastAxisTapRef = useRef<{ zone: AxisHitZone; ts: number } | null>(null);
  const drawingDragRef = useRef<{
    drawingId: string;
    anchorIdx: number | 'body';
    origAnchors: CoordinateAnchor[];
    startAnchor: CoordinateAnchor;
    latestAnchors: CoordinateAnchor[];
    clone: boolean;
    moved: boolean;
  } | null>(null);
  const brushRef = useRef<CoordinateAnchor[] | null>(null);

  const [size, setSize] = useState({ width: 800, height: 420 });
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [hoverZone, setHoverZone] = useState<AxisHitZone>('plot');
  const [activeDragZone, setActiveDragZone] = useState<AxisHitZone | null>(null);
  const [viewport, setViewport] = useState<ChartViewport>({
    rightOffsetBars: 4,
    barSpacingPx: 10,
    priceScaleMode: props.priceScaleMode,
    manualPriceMin: null,
    manualPriceMax: null,
    inverted: Boolean(props.priceScaleInverted),
  });

  useEffect(() => {
    if (!props.rangeRequest || props.candles.length === 0) return;
    const plotW = Math.max(120, size.width - 82);
    const targetBars = props.rangeRequest.bars === 'all' ? props.candles.length : Math.min(props.candles.length, props.rangeRequest.bars);
    const nextSpacing = Math.max(0.5, Math.min(40, plotW / Math.max(8, targetBars)));
    setViewport((prev) => ({
      ...prev,
      rightOffsetBars: 4,
      barSpacingPx: nextSpacing,
      manualPriceMin: null,
      manualPriceMax: null,
    }));
  }, [props.rangeRequest, props.candles.length, size.width]);

  useEffect(() => {
    const cmd = props.navCommand;
    if (!cmd) return;
    setViewport((prev) => {
      if (cmd.kind === 'pan') {
        // Positive delta moves view right (towards newer bars); negative moves left (older bars).
        return { ...prev, rightOffsetBars: prev.rightOffsetBars - (cmd.delta ?? 1) };
      }
      if (cmd.kind === 'jump_edge') {
        if ((cmd.delta ?? 1) < 0 && props.candles.length > 0) {
          const plotW = Math.max(120, size.width - 82);
          const visibleBars = Math.max(1, plotW / prev.barSpacingPx);
          return { ...prev, rightOffsetBars: -(props.candles.length - visibleBars - 2) };
        }
        return { ...prev, rightOffsetBars: 4 };
      }
      if (cmd.kind === 'zoom') {
        const factor = (cmd.delta ?? 1) > 0 ? 1.18 : 0.85;
        return { ...prev, barSpacingPx: Math.max(0.5, Math.min(48, prev.barSpacingPx * factor)) };
      }
      if (cmd.kind === 'goto_ts' && cmd.ts !== undefined && props.candles.length > 0) {
        const targetIdx = timeToBarIndex(props.candles, cmd.ts);
        const plotW = Math.max(120, size.width - 82);
        const visibleBars = Math.max(1, plotW / prev.barSpacingPx);
        const rightBar = targetIdx + visibleBars * 0.5;
        return { ...prev, rightOffsetBars: rightBar - (props.candles.length - 1) };
      }
      // reset
      return {
        ...prev,
        rightOffsetBars: 4,
        barSpacingPx: 10,
        manualPriceMin: null,
        manualPriceMax: null,
        inverted: false,
      };
    });
  }, [props.navCommand, props.candles, size.width]);

  const [localCrosshair, setLocalCrosshair] = useState<{ x: number; y: number } | null>(null);
  const [hoverAnchor, setHoverAnchor] = useState<CoordinateAnchor | null>(null);
  const [brushPreview, setBrushPreview] = useState<CoordinateAnchor[]>([]);
  const [hoverCandle, setHoverCandle] = useState<CandleRecord | null>(null);

  useEffect(() => {
    setViewport((prev) => ({
      ...prev,
      priceScaleMode: props.priceScaleMode,
      inverted: Boolean(props.priceScaleInverted),
    }));
  }, [props.priceScaleMode, props.priceScaleInverted]);

  // Always reset viewport to the latest candle & Auto price scale when switching pair or timeframe
  // so old manualPriceMin/Max or scroll offsets never push the new pair off-screen.
  const pairKeyRef = useRef(`${props.venueLabel}:${props.symbolLabel}:${props.timeframe ?? ''}`);
  useEffect(() => {
    const nextKey = `${props.venueLabel}:${props.symbolLabel}:${props.timeframe ?? ''}`;
    if (pairKeyRef.current === nextKey) return;
    pairKeyRef.current = nextKey;
    dragRef.current = null;
    drawingDragRef.current = null;
    setActiveDragZone(null);
    setLocalCrosshair(null);
    setHoverAnchor(null);
    setHoverCandle(null);
    setViewport((prev) => ({
      ...prev,
      rightOffsetBars: 4,
      barSpacingPx: 10,
      manualPriceMin: null,
      manualPriceMax: null,
      inverted: Boolean(props.priceScaleInverted),
    }));
  }, [props.venueLabel, props.symbolLabel, props.timeframe, props.priceScaleInverted]);

  // Reset hoverCandle when Replay steps back or dataset changes so no phantom future bar stays in OHLC legend.
  const lastCandleTs = props.candles[props.candles.length - 1]?.open_time_utc ?? null;
  useEffect(() => {
    setHoverCandle((prev) => {
      if (!prev) return null;
      if (lastCandleTs === null || prev.open_time_utc > lastCandleTs) return null;
      return prev;
    });
  }, [props.candles.length, lastCandleTs]);

  // Native non-passive wheel listener: Shift+Wheel pans horizontally; Wheel / Ctrl+Wheel zooms smoothly.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.shiftKey) {
        const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        setViewport((prev) => ({
          ...prev,
          rightOffsetBars: prev.rightOffsetBars - delta / Math.max(4, prev.barSpacingPx * 2.5),
        }));
        return;
      }
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      setViewport((prev) => ({
        ...prev,
        barSpacingPx: Math.max(0.5, Math.min(48, prev.barSpacingPx * factor)),
      }));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 40 && rect.height > 40) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);

    const t0 = performance.now();
    const crosshair =
      localCrosshair ??
      (props.externalCrosshair
        ? {
            x: props.externalCrosshair.xRatio * Math.max(1, size.width - 82),
            y: props.externalCrosshair.yRatio * Math.max(1, size.height - 26),
          }
        : null);

    const preview: DrawingPreview | null =
      (props.activeTool === 'brush' || props.activeTool === 'highlighter') && brushPreview.length > 0
        ? {
            kind: props.activeTool,
            anchors: brushPreview,
            hoverAnchor: brushPreview[brushPreview.length - 1] ?? null,
          }
        : props.activeTool !== 'cursor' && props.pendingAnchors.length > 0
          ? {
              kind: props.activeTool,
              anchors: props.pendingAnchors,
              hoverAnchor,
            }
          : null;

    plotRef.current = renderChartCanvas({
      ctx,
      width: size.width,
      height: size.height,
      dpr,
      candles: props.candles,
      gaps: props.gaps,
      priceScale: props.priceScale,
      style: props.style,
      viewport,
      indicators: props.indicatorsHidden ? [] : props.indicators,
      drawings: props.drawingsHidden ? [] : props.drawings,
      selectedDrawingId: props.selectedDrawingId,
      preview,
      replayMode: props.replayMode,
      venueLabel: props.venueLabel,
      symbolLabel: props.symbolLabel,
      priceBasisLabel: props.priceBasisLabel,
      crosshair,
      ...(props.cursorMode ? { cursorMode: props.cursorMode } : {}),
      showVolume: props.showVolume,
      theme: props.theme ?? 'dark',
      ...(props.activeTheme !== undefined ? { activeTheme: props.activeTheme } : {}),
      ...(props.timeframe ? { timeframe: props.timeframe } : {}),
      ...(props.chartSettings ? { chartSettings: props.chartSettings } : {}),
      ...(props.alertLines ? { alertLines: props.alertLines } : {}),
      ...(props.paperOrderLines && !props.ordersHidden ? { paperOrderLines: props.paperOrderLines } : {}),
      ...(props.comparisonPoints ? { comparisonPoints: props.comparisonPoints } : {}),
      ...(props.comparisonLabel ? { comparisonLabel: props.comparisonLabel } : {}),
      ...(props.blindMode ? { blindMode: true } : {}),
      ...(props.orderFlow ? { orderFlow: props.orderFlow } : {}),
      ...(props.newsEvents ? { newsEvents: props.newsEvents } : {}),
      ...(props.replayTradeMarkers && !props.ordersHidden ? { replayTradeMarkers: props.replayTradeMarkers } : {}),
      ...(props.liquidations ? { liquidations: props.liquidations } : {}),
    });
    props.onFrameTime?.(performance.now() - t0);
  }, [
    size,
    viewport,
    localCrosshair,
    hoverAnchor,
    brushPreview,
    props.externalCrosshair,
    props.candles,
    props.gaps,
    props.priceScale,
    props.style,
    props.indicators,
    props.indicatorsHidden,
    props.ordersHidden,
    props.cursorMode,
    props.drawings,
    props.drawingsHidden,
    props.selectedDrawingId,
    props.activeTool,
    props.pendingAnchors,
    props.replayMode,
    props.venueLabel,
    props.symbolLabel,
    props.priceBasisLabel,
    props.showVolume,
    props.theme,
    props.activeTheme,
    props.timeframe,
    props.chartSettings,
    props.alertLines,
    props.paperOrderLines,
    props.comparisonPoints,
    props.comparisonLabel,
    props.blindMode,
    props.orderFlow,
    props.newsEvents,
    props.replayTradeMarkers,
    props.liquidations,
  ]);

  const toMarketAnchor = (clientX: number, clientY: number, shiftConstrain = false, ctrlOverride = false): CoordinateAnchor | null => {
    const canvas = canvasRef.current;
    const plot = plotRef.current;
    if (!canvas || !plot || props.candles.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    let x = clientX - rect.left;
    let y = clientY - rect.top;
    const { startIdx, endIdx, rightBarFloat } = computeVisibleRange(props.candles.length, plot.width, viewport);
    const bounds = computePriceBounds(props.candles, startIdx, endIdx, viewport);

    // Shift constrains trendline/ray angles (0°, 45°, 90°) or rectangle/ellipse proportions (square/circle).
    const firstPending = props.pendingAnchors[0];
    if ((shiftConstrain || props.shiftHeld) && firstPending && props.activeTool !== 'cursor') {
      const p0x = barIndexToX(timeToBarIndex(props.candles, firstPending.utc_ts), rightBarFloat, plot, viewport);
      const p0y = priceToY(firstPending.scaled_price, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
      const dx = x - p0x;
      const dy = y - p0y;
      if (props.activeTool === 'rectangle' || props.activeTool === 'ellipse') {
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        x = p0x + Math.sign(dx || 1) * side;
        y = p0y + Math.sign(dy || 1) * side;
      } else if (props.activeTool === 'trendline' || props.activeTool === 'ray' || props.activeTool === 'extended_line' || props.activeTool === 'parallel_channel') {
        const angle = Math.atan2(dy, dx);
        const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        const len = Math.hypot(dx, dy);
        x = p0x + Math.cos(snapped) * len;
        y = p0y + Math.sin(snapped) * len;
      }
    }

    const barIdx = xToBarIndex(x, rightBarFloat, plot, viewport);
    const utcTs = barIndexToTime(props.candles, barIdx);
    let price = Math.round(yToPrice(y, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)));
    // Holding Ctrl temporarily toggles Magnet mode (XOR). Magic cursor forces smart snap.
    const magnetActive =
      props.cursorMode === 'cursor_magic' ||
      Boolean(props.magnetEnabled) !== Boolean(ctrlOverride || props.ctrlHeld);
    if (magnetActive) {
      const clampedIdx = Math.max(0, Math.min(props.candles.length - 1, barIdx));
      const c = props.candles[clampedIdx]!;
      const candidates = [c.open, c.high, c.low, c.close];
      if ((props.magnetSnapIndicators || props.cursorMode === 'cursor_magic') && !props.indicatorsHidden) {
        for (const ind of props.indicators) {
          if (ind.pane !== 'overlay') continue;
          const v = ind.values[clampedIdx];
          if (v !== null && v !== undefined && Number.isFinite(v)) candidates.push(Math.round(v));
        }
      }
      let best = candidates[0]!;
      let bestDist = Math.abs(best - price);
      for (const p of candidates) {
        const d = Math.abs(p - price);
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      const strength = props.chartSettings?.overlays.magnetStrength ?? 'strong';
      if (strength === 'strong') {
        price = best;
      } else {
        const bestY = priceToY(best, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
        if (Math.abs(bestY - y) <= 14) price = best;
      }
    }
    return { utc_ts: utcTs, scaled_price: price, price_scale: props.priceScale };
  };

  /** Direct chart hit-test so clicking near any drawing selects it immediately. */
  const hitTestDrawing = (clientX: number, clientY: number): string | null => {
    if (props.drawingsHidden) return null;
    const canvas = canvasRef.current;
    const plot = plotRef.current;
    if (!canvas || !plot || props.candles.length === 0) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const { startIdx, endIdx, rightBarFloat } = computeVisibleRange(props.candles.length, plot.width, viewport);
    const bounds = computePriceBounds(props.candles, startIdx, endIdx, viewport);
    const sorted = [...props.drawings].sort((a, b) => a.z_index - b.z_index);

    for (let i = sorted.length - 1; i >= 0; i--) {
      const d = sorted[i]!;
      if (!d.visible || d.anchors.length === 0) continue;
      const styleCfg = parseDrawingStyle(d, props.theme ?? 'dark');
      if (!isDrawingVisibleForTimeframe(styleCfg, props.timeframe)) continue;
      const pts = d.anchors.map((a) => ({
        x: barIndexToX(timeToBarIndex(props.candles, a.utc_ts), rightBarFloat, plot, viewport),
        y: priceToY(a.scaled_price, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)),
        anchor: a,
      }));
      const p0 = pts[0]!;
      const p1 = pts[1] ?? p0;

      if (d.kind === 'horizontal_line' && Math.abs(y - p0.y) <= 7) return d.id;
      if (d.kind === 'horizontal_ray' && Math.abs(y - p0.y) <= 7 && (styleCfg.extendLeft || x >= p0.x - 6)) return d.id;
      if (d.kind === 'vertical_line' && Math.abs(x - p0.x) <= 7) return d.id;
      if (d.kind === 'crossline' && (Math.abs(x - p0.x) <= 7 || Math.abs(y - p0.y) <= 7)) return d.id;
      if (d.kind === 'brush') {
        for (let k = 0; k < pts.length - 1; k++) {
          if (distToSegment(x, y, pts[k]!.x, pts[k]!.y, pts[k + 1]!.x, pts[k + 1]!.y) <= 8) return d.id;
        }
      }
      if (d.kind === 'rectangle' || d.kind === 'ellipse' || d.kind === 'price_date_measure') {
        const minX = Math.min(p0.x, p1.x) - 5;
        const maxX = Math.max(p0.x, p1.x) + 5;
        const minY = Math.min(p0.y, p1.y) - 5;
        const maxY = Math.max(p0.y, p1.y) + 5;
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) return d.id;
      }
      if (d.kind === 'fib_retracement' || d.kind === 'fib_extension') {
        const left = styleCfg.extendLeft ? 0 : Math.min(p0.x, p1.x) - 6;
        const right = styleCfg.extendRight ? plot.width : Math.max(p0.x, p1.x, left + 130) + 6;
        if (x >= left && x <= right) {
          for (const lv of styleCfg.fibLevels) {
            if (!lv.enabled) continue;
            const aS = styleCfg.fibReverse ? p1.anchor.scaled_price : p0.anchor.scaled_price;
            const aE = styleCfg.fibReverse ? p0.anchor.scaled_price : p1.anchor.scaled_price;
            const extA = d.kind === 'fib_extension' && pts[2] ? pts[2].anchor.scaled_price : null;
            const price = extA !== null ? extA + (aE - aS) * lv.ratio : aS + (aE - aS) * lv.ratio;
            const ly = priceToY(price, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
            if (Math.abs(y - ly) <= 6) return d.id;
          }
        }
      }
      if (d.kind === 'long_position' || d.kind === 'short_position') {
        const p2 = pts[2] ?? p1;
        const w = Math.max(85, Math.abs(p1.x - p0.x));
        const minY = Math.min(p0.y, p1.y, p2.y) - 5;
        const maxY = Math.max(p0.y, p1.y, p2.y) + 5;
        if (x >= p0.x - 5 && x <= p0.x + w + 5 && y >= minY && y <= maxY) return d.id;
      }
      if (d.kind === 'text_callout' && Math.hypot(x - p0.x, y - p0.y) <= 28) return d.id;
      // Extended ray / line / trendline / pitchfork / anchor handle proximity
      if (pts.some((pt) => Math.hypot(x - pt.x, y - pt.y) <= 10)) return d.id;
      if ((d.kind === 'ray' || d.kind === 'extended_line' || styleCfg.extendLeft || styleCfg.extendRight) && Math.abs(p1.x - p0.x) > 0.1) {
        const slope = (p1.y - p0.y) / (p1.x - p0.x);
        const sx = d.kind === 'extended_line' || styleCfg.extendLeft ? 0 : p0.x;
        const ex = d.kind === 'ray' || d.kind === 'extended_line' || styleCfg.extendRight ? plot.width : p1.x;
        if (distToSegment(x, y, sx, p0.y + slope * (sx - p0.x), ex, p0.y + slope * (ex - p0.x)) <= 8) return d.id;
      }
      if (distToSegment(x, y, p0.x, p0.y, p1.x, p1.y) <= 8) return d.id;
      if (d.kind === 'parallel_channel' && pts[2]) {
        const dy = pts[2].y - p0.y;
        if (distToSegment(x, y, p0.x, p0.y + dy, p1.x, p1.y + dy) <= 8) return d.id;
      }
    }
    return null;
  };

  const activeCandle = hoverCandle ?? props.candles[props.candles.length - 1] ?? null;
  const sl = props.chartSettings?.statusLine;
  const showOhlc = sl?.showOhlc ?? true;
  const showVolLegend = sl?.showVolume ?? true;
  const showChange = sl?.showBarChange ?? true;
  const showPartial = sl?.showPartialPill ?? true;
  const delta = activeCandle ? activeCandle.close - activeCandle.open : 0;
  const pct = activeCandle && activeCandle.open !== 0 ? (delta / Math.abs(activeCandle.open)) * 100 : 0;

  return (
    <div
      ref={containerRef}
      className={`chart-pane ${props.isFocused ? 'chart-pane-focused' : ''}`}
      onMouseDown={() => {
        props.onFocus();
        setCtxMenu(null);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        const rect = e.currentTarget.getBoundingClientRect();
        setCtxMenu({ x: Math.min(rect.width - 170, e.clientX - rect.left), y: Math.min(rect.height - 120, e.clientY - rect.top) });
      }}
      data-testid={`chart-pane-${props.paneId}`}
    >
      {activeCandle && (showOhlc || showVolLegend || showChange || (sl?.showSymbolBadge ?? true)) ? (
        <div className="ohlc-legend">
          <div className="tv-status-row1">
            {(sl?.showSymbolBadge ?? true) ? (
              <span className="tv-status-title">
                <span className="tv-sym-dot" />
                <strong>{props.blindMode ? 'BLIND PRACTICE' : props.symbolLabel}</strong>
                <span className="tv-status-meta"> · {props.timeframe ?? '15m'}{props.blindMode ? ' · HIDDEN' : ` · ${props.venueLabel.toUpperCase()}`}</span>
                <span className="tv-basis-pill">{props.blindMode ? 'BLIND' : props.priceBasisLabel.toUpperCase()}</span>
              </span>
            ) : null}
            {showOhlc ? (
              <span className="tv-ohlc-vals">
                <span className="tv-k">O</span><span style={{ color: delta >= 0 ? 'var(--ok)' : 'var(--err)' }}>{formatScaledPrice(activeCandle.open, props.priceScale)}</span>
                <span className="tv-k">H</span><span style={{ color: delta >= 0 ? 'var(--ok)' : 'var(--err)' }}>{formatScaledPrice(activeCandle.high, props.priceScale)}</span>
                <span className="tv-k">L</span><span style={{ color: delta >= 0 ? 'var(--ok)' : 'var(--err)' }}>{formatScaledPrice(activeCandle.low, props.priceScale)}</span>
                <span className="tv-k">C</span><span style={{ color: delta >= 0 ? 'var(--ok)' : 'var(--err)' }}>{formatScaledPrice(activeCandle.close, props.priceScale)}</span>
              </span>
            ) : null}
            {showChange ? (
              <span style={{ color: delta >= 0 ? 'var(--ok)' : 'var(--err)', fontWeight: 500 }}>
                {delta >= 0 ? '+' : ''}{formatScaledPrice(delta, props.priceScale)} ({pct >= 0 ? '+' : ''}{pct.toFixed(2)}%)
              </span>
            ) : null}
            {showPartial && activeCandle.quality_flag === 'partial_bar' ? <span className="pill-amber">PARTIAL</span> : null}
          </div>
          {showVolLegend ? (
            <div className="tv-status-row2">
              <span className="tv-k">Volume</span>{' '}
              <span style={{ color: delta >= 0 ? 'var(--ok)' : 'var(--err)' }}>
                {activeCandle.volume_status === 'missing' || activeCandle.volume === null ? 'N/A' : activeCandle.volume}
              </span>
              {!props.indicatorLegend
                ? props.indicators.filter((i) => i.pane === 'overlay').slice(0, 4).map((ind) => (
                    <span key={ind.id} className="tv-ind-inline">
                      <span style={{ color: ind.color, fontWeight: 600 }}>{ind.title}</span>
                    </span>
                  ))
                : null}
            </div>
          ) : null}
          {props.indicatorLegend ? <IndicatorLegendBar {...props.indicatorLegend} /> : null}
        </div>
      ) : null}
      {ctxMenu ? (
        <div
          style={{
            position: 'absolute',
            left: Math.max(4, ctxMenu.x),
            top: Math.max(4, ctxMenu.y),
            zIndex: 45,
            minWidth: 164,
            background: 'var(--panel)',
            border: '1px solid var(--border)',
            borderRadius: 6,
            padding: 4,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            boxShadow: '0 10px 24px rgba(0,0,0,0.4)',
          }}
          data-testid="chart-context-menu"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="draw-float-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              setCtxMenu(null);
              props.onOpenChartSettings?.();
            }}
          >
            ⚙ Chart Settings…
          </button>
          <button
            type="button"
            className="draw-float-btn"
            style={{ justifyContent: 'flex-start' }}
            onClick={() => {
              setCtxMenu(null);
              setViewport((prev) => ({ ...prev, rightOffsetBars: 4, barSpacingPx: 10, manualPriceMin: null, manualPriceMax: null }));
            }}
          >
            ↺ Reset Chart View
          </button>
          {props.onToggleTheme ? (
            <button
              type="button"
              className="draw-float-btn"
              style={{ justifyContent: 'flex-start' }}
              onClick={() => {
                setCtxMenu(null);
                props.onToggleTheme?.();
              }}
            >
              {props.theme === 'light' ? '🌙 Switch to Dark Theme' : '☀ Switch to Light Theme'}
            </button>
          ) : null}
        </div>
      ) : null}
      <canvas
        ref={canvasRef}
        className="chart-canvas"
        style={{
          width: size.width,
          height: size.height,
          touchAction: 'none',
          cursor:
            activeDragZone === 'price_axis' || (props.activeTool === 'cursor' && hoverZone === 'price_axis')
              ? 'ns-resize'
              : activeDragZone === 'time_axis' || (props.activeTool === 'cursor' && hoverZone === 'time_axis')
                ? 'ew-resize'
                : activeDragZone === 'plot'
                  ? 'grabbing'
                  : props.activeTool === 'cursor'
                    ? props.cursorMode === 'cursor_arrow'
                      ? 'default'
                      : props.cursorMode === 'cursor_dot'
                        ? 'cell'
                        : props.cursorMode === 'cursor_demo'
                          ? 'none'
                          : props.cursorMode === 'cursor_eraser'
                            ? 'not-allowed'
                            : 'crosshair'
                    : 'cell',
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button === 2) return;
          props.onFocus();
          setCtxMenu(null);

          const canvas = canvasRef.current;
          const plot = plotRef.current;
          if (!canvas || !plot) return;

          // Track touch pointers for 2-finger pinch-to-zoom on phones & tablets
          if (e.pointerType === 'touch') {
            touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (touchPointsRef.current.size === 2) {
              const [p1, p2] = [...touchPointsRef.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
              pinchRef.current = {
                startDist: Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y)),
                startBarSpacingPx: viewport.barSpacingPx,
              };
              dragRef.current = null;
              setActiveDragZone(null);
              return;
            }
          }

          const rect = canvas.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;
          const edgeMargin = e.pointerType === 'touch' ? 10 : 0;
          const zone = getAxisHitZone(x, y, plot, edgeMargin);

          // Price-axis vertical zoom & time-axis horizontal zoom ALWAYS work directly (mouse & finger!)
          if ((zone === 'price_axis' || zone === 'time_axis') && props.candles.length > 0) {
            const now = Date.now();
            const lastTap = lastAxisTapRef.current;
            // Double-tap on touch resets the tapped axis cleanly just like TradingView mobile
            if (e.pointerType === 'touch' && lastTap && lastTap.zone === zone && now - lastTap.ts < 320) {
              lastAxisTapRef.current = null;
              if (zone === 'price_axis') {
                setViewport((prev) => ({ ...prev, manualPriceMin: null, manualPriceMax: null }));
              } else {
                setViewport((prev) => ({ ...prev, barSpacingPx: 10, rightOffsetBars: 4 }));
              }
              return;
            }
            lastAxisTapRef.current = { zone, ts: now };

            const { startIdx, endIdx } = computeVisibleRange(props.candles.length, plot.width, viewport);
            const rawBounds = computePriceBounds(props.candles, startIdx, endIdx, viewport);
            const isManual = viewport.manualPriceMin !== null && viewport.manualPriceMax !== null;
            const spanRaw = rawBounds.max - rawBounds.min || 1;
            const topPad = isManual ? 0 : spanRaw * (Math.max(0, Math.min(35, props.chartSettings?.scales.topMarginPct ?? 0)) / 100);
            const botPad = isManual ? 0 : spanRaw * (Math.max(0, Math.min(35, props.chartSettings?.scales.bottomMarginPct ?? 0)) / 100);
            try {
              canvas.setPointerCapture(e.pointerId);
            } catch {
              // ignore unsupported pointer capture
            }
            dragRef.current = {
              mode: zone,
              pointerId: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              startRightOffset: viewport.rightOffsetBars,
              startBarSpacingPx: viewport.barSpacingPx,
              startPriceMin: rawBounds.min - botPad,
              startPriceMax: rawBounds.max + topPad,
              wasManualPrice: isManual,
              moved: false,
            };
            setActiveDragZone(zone);
            return;
          }

          if (e.altKey && props.activeTool === 'cursor' && props.canMaximize && props.onAltClickPane) {
            props.onAltClickPane();
            return;
          }
          if (e.shiftKey && props.activeTool === 'cursor' && props.onShiftClickMeasure) {
            const anchor = toMarketAnchor(e.clientX, e.clientY, false, e.ctrlKey || e.metaKey);
            if (anchor) props.onShiftClickMeasure(anchor);
            return;
          }
          if (props.activeTool === 'cursor' && props.cursorMode === 'cursor_eraser' && props.onEraseDrawing) {
            const hit = hitTestDrawing(e.clientX, e.clientY);
            if (hit) props.onEraseDrawing(hit);
            return;
          }
          if (props.activeTool === 'brush' || props.activeTool === 'highlighter') {
            const anchor = toMarketAnchor(e.clientX, e.clientY, e.shiftKey, e.ctrlKey || e.metaKey);
            if (anchor) {
              brushRef.current = [anchor];
              setBrushPreview([anchor]);
            }
            return;
          }
          if (props.activeTool !== 'cursor') {
            const anchor = toMarketAnchor(e.clientX, e.clientY, e.shiftKey, e.ctrlKey || e.metaKey);
            if (anchor) props.onPlaceAnchor?.(anchor, props.activeTool);
            return;
          }
          // Drag-to-modify Paper Order Entry / SL / TP lines & Alert lines directly on chart
          if (props.candles.length > 0 && (props.onDragOrderLine || props.onDragAlertLine)) {
            const { startIdx, endIdx } = computeVisibleRange(props.candles.length, plot.width, viewport);
            const bounds = computePriceBounds(props.candles, startIdx, endIdx, viewport);
            if (props.onDragOrderLine && props.paperOrderLines && props.paperOrderLines.length > 0) {
              for (const ol of props.paperOrderLines) {
                const oy = priceToY(ol.priceScaled, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
                if (Math.abs(y - oy) <= (e.pointerType === 'touch' ? 14 : 8)) {
                  try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                  lineDragRef.current = { kind: 'order', orderId: ol.orderId, field: ol.field, pointerId: e.pointerId };
                  setActiveDragZone('price_axis');
                  return;
                }
              }
            }
            if (props.onDragAlertLine && props.alertLines && props.alertLines.length > 0) {
              for (const al of props.alertLines) {
                const ay = priceToY(al.threshold_scaled, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
                if (Math.abs(y - ay) <= (e.pointerType === 'touch' ? 14 : 8)) {
                  try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
                  lineDragRef.current = { kind: 'alert', alertId: al.id, pointerId: e.pointerId };
                  setActiveDragZone('price_axis');
                  return;
                }
              }
            }
          }
          // Direct on-canvas drag/resize of selected unlocked drawing (handle OR body; Ctrl+Drag clones!)
          if (props.selectedDrawingId && !props.drawingsHidden && props.onMoveDrawingAnchors) {
            const sel = props.drawings.find((d) => d.id === props.selectedDrawingId);
            if (sel && !sel.locked && sel.visible && props.candles.length > 0) {
              const { startIdx, endIdx, rightBarFloat } = computeVisibleRange(props.candles.length, plot.width, viewport);
              const bounds = computePriceBounds(props.candles, startIdx, endIdx, viewport);
              let hitAnchorIdx: number | 'body' | null = null;
              for (let i = 0; i < sel.anchors.length; i++) {
                const a = sel.anchors[i]!;
                const ax = barIndexToX(timeToBarIndex(props.candles, a.utc_ts), rightBarFloat, plot, viewport);
                const ay = priceToY(a.scaled_price, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
                if (Math.hypot(x - ax, y - ay) <= (e.pointerType === 'touch' ? 18 : 11)) {
                  hitAnchorIdx = i;
                  break;
                }
              }
              if (hitAnchorIdx === null && hitTestDrawing(e.clientX, e.clientY) === sel.id) {
                hitAnchorIdx = 'body';
              }
              if (hitAnchorIdx !== null) {
                const startAnchor = toMarketAnchor(e.clientX, e.clientY, false, false);
                if (startAnchor) {
                  try {
                    canvas.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  drawingDragRef.current = {
                    drawingId: sel.id,
                    anchorIdx: hitAnchorIdx,
                    origAnchors: [...sel.anchors],
                    startAnchor,
                    latestAnchors: [...sel.anchors],
                    clone: e.ctrlKey || e.metaKey,
                    moved: false,
                  };
                  return;
                }
              }
            }
          }

          const { startIdx, endIdx } = computeVisibleRange(props.candles.length, plot.width, viewport);
          const rawBounds = computePriceBounds(props.candles, startIdx, endIdx, viewport);
          const isManual = viewport.manualPriceMin !== null && viewport.manualPriceMax !== null;
          const spanRaw = rawBounds.max - rawBounds.min || 1;
          const topPad = isManual ? 0 : spanRaw * (Math.max(0, Math.min(35, props.chartSettings?.scales.topMarginPct ?? 0)) / 100);
          const botPad = isManual ? 0 : spanRaw * (Math.max(0, Math.min(35, props.chartSettings?.scales.bottomMarginPct ?? 0)) / 100);
          try {
            canvas.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          dragRef.current = {
            mode: 'plot',
            pointerId: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            startRightOffset: viewport.rightOffsetBars,
            startBarSpacingPx: viewport.barSpacingPx,
            startPriceMin: rawBounds.min - botPad,
            startPriceMax: rawBounds.max + topPad,
            wasManualPrice: isManual,
            moved: false,
          };
          setActiveDragZone('plot');
        }}
        onPointerMove={(e) => {
          const canvas = canvasRef.current;
          const plot = plotRef.current;
          if (!canvas || !plot) return;

          // Update 2-finger pinch zoom smoothly
          if (e.pointerType === 'touch' && touchPointsRef.current.has(e.pointerId)) {
            touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (touchPointsRef.current.size === 2 && pinchRef.current) {
              const [p1, p2] = [...touchPointsRef.current.values()] as [{ x: number; y: number }, { x: number; y: number }];
              const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
              const nextSpacing = Math.max(0.5, Math.min(64, pinchRef.current.startBarSpacingPx * (dist / pinchRef.current.startDist)));
              setViewport((prev) => ({ ...prev, barSpacingPx: nextSpacing }));
              return;
            }
          }

          const rect = canvas.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const y = e.clientY - rect.top;

          if (!dragRef.current) {
            const z = getAxisHitZone(x, y, plot, 0);
            if (z !== hoverZone) setHoverZone(z);
          }

          if (lineDragRef.current && lineDragRef.current.pointerId === e.pointerId && props.candles.length > 0) {
            const { startIdx, endIdx } = computeVisibleRange(props.candles.length, plot.width, viewport);
            const bounds = computePriceBounds(props.candles, startIdx, endIdx, viewport);
            const nextPrice = Math.round(yToPrice(y, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)));
            const ld = lineDragRef.current;
            if (ld.kind === 'order') props.onDragOrderLine?.(ld.orderId, ld.field, nextPrice);
            else props.onDragAlertLine?.(ld.alertId, nextPrice);
            return;
          }

          if (drawingDragRef.current && props.onMoveDrawingAnchors) {
            const curAnchor = toMarketAnchor(e.clientX, e.clientY, false, e.ctrlKey || e.metaKey);
            if (!curAnchor) return;
            const dd = drawingDragRef.current;
            dd.moved = true;
            let dt = curAnchor.utc_ts - dd.startAnchor.utc_ts;
            let dp = curAnchor.scaled_price - dd.startAnchor.scaled_price;
            // Shift+Drag locks movement strictly horizontal or vertical
            if (e.shiftKey) {
              const p0 = dd.startAnchor;
              const startX = barIndexToX(timeToBarIndex(props.candles, p0.utc_ts), computeVisibleRange(props.candles.length, plot.width, viewport).rightBarFloat, plot, viewport);
              const bounds = computePriceBounds(props.candles, 0, props.candles.length, viewport);
              const startY = priceToY(p0.scaled_price, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
              if (Math.abs(x - startX) >= Math.abs(y - startY)) dp = 0;
              else dt = 0;
            }
            const nextAnchors =
              dd.anchorIdx === 'body'
                ? dd.origAnchors.map((a) => ({
                    ...a,
                    utc_ts: Math.max(0, Math.round(a.utc_ts + dt)),
                    scaled_price: Math.round(a.scaled_price + dp),
                  }))
                : dd.origAnchors.map((a, idx) =>
                    idx === dd.anchorIdx
                      ? {
                          ...a,
                          utc_ts: Math.max(0, Math.round(a.utc_ts + dt)),
                          scaled_price: Math.round(a.scaled_price + dp),
                        }
                      : a,
                  );
            dd.latestAnchors = nextAnchors;
            if (!dd.clone) {
              props.onMoveDrawingAnchors(dd.drawingId, nextAnchors, false, false);
            }
            return;
          }

          if ((props.activeTool === 'brush' || props.activeTool === 'highlighter') && brushRef.current) {
            const anchor = toMarketAnchor(e.clientX, e.clientY, e.shiftKey, e.ctrlKey || e.metaKey);
            if (anchor) {
              const last = brushRef.current[brushRef.current.length - 1];
              if (!last || last.utc_ts !== anchor.utc_ts || Math.abs(last.scaled_price - anchor.scaled_price) > 0) {
                brushRef.current = [...brushRef.current.slice(-180), anchor];
                setBrushPreview(brushRef.current);
              }
            }
            return;
          }

          // Handle active drag modes: price axis zoom, time axis zoom, or plot pan!
          const drag = dragRef.current;
          if (drag && drag.pointerId === e.pointerId) {
            const dx = e.clientX - drag.x;
            const dy = e.clientY - drag.y;
            if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;

            if (drag.mode === 'price_axis') {
              const next = zoomPriceBounds(drag.startPriceMin, drag.startPriceMax, dy, viewport.priceScaleMode);
              setViewport((prev) => ({
                ...prev,
                manualPriceMin: next.min,
                manualPriceMax: next.max,
              }));
              return;
            }
            if (drag.mode === 'time_axis') {
              const nextSpacing = zoomBarSpacing(drag.startBarSpacingPx, dx);
              setViewport((prev) => ({
                ...prev,
                barSpacingPx: nextSpacing,
              }));
              return;
            }
            // Free 2D plot pan: horizontal always; vertical unlocks automatically as soon as |dy| > 3px
            if (!drag.wasManualPrice && Math.abs(dy) > 3) {
              drag.wasManualPrice = true;
            }
            const allowVertical = drag.wasManualPrice;
            setViewport((prev) => {
              const nextRight = drag.startRightOffset + dx / prev.barSpacingPx;
              if (allowVertical) {
                const nextP = panPriceBounds(
                  drag.startPriceMin,
                  drag.startPriceMax,
                  dy,
                  plot.height,
                  prev.priceScaleMode,
                  Boolean(prev.inverted),
                );
                return {
                  ...prev,
                  rightOffsetBars: nextRight,
                  manualPriceMin: nextP.min,
                  manualPriceMax: nextP.max,
                };
              }
              return { ...prev, rightOffsetBars: nextRight };
            });
            return;
          }

          setLocalCrosshair({ x, y });
          if (props.activeTool !== 'cursor') {
            setHoverAnchor(toMarketAnchor(e.clientX, e.clientY, e.shiftKey, e.ctrlKey || e.metaKey));
          }
          props.onCrosshairMove?.({
            xRatio: Math.max(0, Math.min(1, x / Math.max(1, plot.width))),
            yRatio: Math.max(0, Math.min(1, y / Math.max(1, plot.height))),
          });
          if (props.candles.length > 0) {
            const { rightBarFloat } = computeVisibleRange(props.candles.length, plot.width, viewport);
            const idx = Math.max(0, Math.min(props.candles.length - 1, xToBarIndex(x, rightBarFloat, plot, viewport)));
            setHoverCandle(props.candles[idx] ?? null);
          }
        }}
        onPointerUp={(e) => {
          touchPointsRef.current.delete(e.pointerId);
          if (touchPointsRef.current.size < 2) pinchRef.current = null;
          if (lineDragRef.current) {
            lineDragRef.current = null;
            setActiveDragZone(null);
            return;
          }
          if (drawingDragRef.current) {
            const dd = drawingDragRef.current;
            drawingDragRef.current = null;
            if (dd.moved && props.onMoveDrawingAnchors) {
              props.onMoveDrawingAnchors(dd.drawingId, dd.latestAnchors, true, dd.clone);
            }
            return;
          }
          if ((props.activeTool === 'brush' || props.activeTool === 'highlighter') && brushRef.current) {
            const pts = brushRef.current;
            brushRef.current = null;
            setBrushPreview([]);
            if (pts.length >= 2) props.onCommitBrush?.(pts);
            return;
          }
          if (dragRef.current && dragRef.current.mode === 'plot' && !dragRef.current.moved && props.activeTool === 'cursor') {
            const hit = hitTestDrawing(e.clientX, e.clientY);
            if (hit && (e.ctrlKey || e.metaKey) && props.onCtrlSelectDrawing) {
              props.onCtrlSelectDrawing(hit);
            } else {
              props.onSelectDrawing?.(hit);
            }
          }
          dragRef.current = null;
          setActiveDragZone(null);
        }}
        onPointerCancel={(e) => {
          touchPointsRef.current.delete(e.pointerId);
          if (touchPointsRef.current.size < 2) pinchRef.current = null;
          lineDragRef.current = null;
          dragRef.current = null;
          setActiveDragZone(null);
        }}
        onPointerLeave={() => {
          if (drawingDragRef.current) {
            const dd = drawingDragRef.current;
            drawingDragRef.current = null;
            if (dd.moved && props.onMoveDrawingAnchors) {
              props.onMoveDrawingAnchors(dd.drawingId, dd.latestAnchors, true, dd.clone);
            }
          }
          if (brushRef.current && brushRef.current.length >= 2) {
            props.onCommitBrush?.(brushRef.current);
          }
          brushRef.current = null;
          setBrushPreview([]);
          if (!activeDragZone) {
            dragRef.current = null;
          }
          setHoverZone('plot');
          setLocalCrosshair(null);
          setHoverAnchor(null);
          setHoverCandle(null);
          props.onCrosshairMove?.(null);
        }}
        onDoubleClick={(e) => {
          const canvas = canvasRef.current;
          const plot = plotRef.current;
          if (canvas && plot) {
            const rect = canvas.getBoundingClientRect();
            const zone = getAxisHitZone(e.clientX - rect.left, e.clientY - rect.top, plot, 0);
            if (zone === 'price_axis') {
              setViewport((prev) => ({ ...prev, manualPriceMin: null, manualPriceMax: null }));
              return;
            }
            if (zone === 'time_axis') {
              setViewport((prev) => ({ ...prev, barSpacingPx: 10, rightOffsetBars: 4 }));
              return;
            }
          }
          if (props.canMaximize && props.onToggleMaximize) {
            props.onToggleMaximize();
          } else if (props.onOpenChartSettings) {
            props.onOpenChartSettings();
          } else {
            setViewport((prev) => ({
              ...prev,
              rightOffsetBars: 4,
              barSpacingPx: 10,
              manualPriceMin: null,
              manualPriceMax: null,
              inverted: false,
            }));
          }
        }}
      />
      {viewport.manualPriceMin !== null && viewport.manualPriceMax !== null ? (
        <button
          type="button"
          className="tb-btn"
          data-testid="price-auto-reset-btn"
          title="Double-click price axis or click to restore Auto price scale"
          style={{
            position: 'absolute',
            right: 6,
            bottom: 30,
            zIndex: 6,
            fontSize: 10,
            fontWeight: 700,
            padding: '2px 6px',
            background: 'var(--accent)',
            color: '#fff',
            border: 'none',
            borderRadius: 4,
          }}
          onClick={() => setViewport((prev) => ({ ...prev, manualPriceMin: null, manualPriceMax: null }))}
        >
          AUTO
        </button>
      ) : null}
      {props.canMaximize && props.onChangePaneTimeframe ? (
        <select
          className="pane-mtf-select"
          aria-label={`Timeframe for pane ${props.paneId}`}
          value={props.paneTimeframe ?? props.timeframe ?? '15m'}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => props.onChangePaneTimeframe?.(e.target.value as Timeframe)}
        >
          {(['1m', '5m', '15m', '1h', '4h', '1d'] as Timeframe[]).map((tf) => (
            <option key={tf} value={tf}>{tf}</option>
          ))}
        </select>
      ) : null}
    </div>
  );
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
