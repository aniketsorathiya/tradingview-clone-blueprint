import type { CandleRecord, CoordinateAnchor, DrawingKind, DrawingObject, GapSegment, Timeframe } from '../../contracts';
import { formatScaledPrice } from '../../contracts';
import {
  computePositionMetrics,
  hexToRgba,
  isDrawingVisibleForTimeframe,
  lineDashForStyle,
  parseDrawingStyle,
  type ThemeMode,
} from '../drawing_tools/drawingSettings';
import { buildVisualEnvelope } from '../performance_guard/performanceGuard';
import {
  defaultChartSettings,
  timeframeDurationMs,
  type ChartSettings,
} from './chartSettings';
import type { ChartThemePreset } from './chartThemes';
import type { OrderFlowBar } from '../data_layer/directProvider';
import { buildRenko } from './barTransforms';
import { computeAnchoredVwap, computeFixedRangeVolumeProfile } from './anchoredTools';
import { renderExtendedDrawing } from './extendedDrawingRenderer';
import type { AlignedComparisonPoint } from './correlationEngine';
import type { EconomicNewsEvent } from './newsEvents';
import {
  computeKeyLevels,
  computeSessionBands,
  computeSmc,
  computeVolumeProfile,
} from './overlaysEngine';
import {
  barIndexToX,
  computePriceBounds,
  computeVisibleRange,
  priceToY,
  snapCrispLine,
  snapPixel,
  timeToBarIndex,
  xToBarIndex,
  yToPrice,
  type ChartViewport,
  type PlotRect,
} from './scales';

export type ChartSeriesStyle = 'candles' | 'hollow_candles' | 'bars' | 'line' | 'area' | 'heikin_ashi' | 'renko';

interface ChartThemePalette {
  bg: string;
  oscBg: string;
  grid: string;
  axisBorder: string;
  axisText: string;
  emptyText: string;
  badgeBg: string;
  badgeText: string;
  crosshairLine: string;
  crosshairTagBg: string;
  crosshairTagText: string;
  hollowBg: string;
  drawingTextFallback: string;
  refLine: string;
}

const CHART_THEMES: Record<ThemeMode, ChartThemePalette> = {
  dark: {
    bg: '#131722',
    oscBg: '#10141f',
    grid: 'rgba(42, 46, 57, 0.7)',
    axisBorder: '#2a2e39',
    axisText: '#b2b5be',
    emptyText: '#787b86',
    badgeBg: 'rgba(30,34,45,0.88)',
    badgeText: '#d1d4dc',
    crosshairLine: '#787b86',
    crosshairTagBg: '#363a45',
    crosshairTagText: '#ffffff',
    hollowBg: '#131722',
    drawingTextFallback: '#e2e8f0',
    refLine: 'rgba(120, 123, 134, 0.35)',
  },
  light: {
    bg: '#ffffff',
    oscBg: '#fafbfc',
    grid: '#edf0f7',
    axisBorder: '#e0e3eb',
    axisText: '#131722',
    emptyText: '#787b86',
    badgeBg: 'rgba(240,243,250,0.9)',
    badgeText: '#131722',
    crosshairLine: '#9598a1',
    crosshairTagBg: '#131722',
    crosshairTagText: '#ffffff',
    hollowBg: '#ffffff',
    drawingTextFallback: '#131722',
    refLine: 'rgba(149, 152, 161, 0.38)',
  },
};

export interface IndicatorPlotLine {
  id: string;
  title: string;
  color: string;
  width?: number;
  values: readonly (number | null)[];
  pane: 'overlay' | 'oscillator';
  group?: string;
  repaintRisk?: boolean;
  refLines?: readonly number[];
  kind?: 'line' | 'histogram';
  zOrder?: number;
}

export interface DrawingPreview {
  kind: DrawingKind;
  anchors: readonly CoordinateAnchor[];
  hoverAnchor: CoordinateAnchor | null;
}

export interface ChartAlertLine {
  id: string;
  threshold_scaled: number;
  label: string;
}

export interface ChartTradeMarker {
  id: string;
  utcTs: number;
  priceScaled: number;
  kind: 'buy' | 'sell' | 'exit';
  label: string;
}

export interface ChartLiquidationMarker {
  utcTs: number;
  value: number;
  side?: string;
}

export interface ChartPaperOrderLine {
  orderId: string;
  field: 'entry' | 'sl' | 'tp' | 'tp2' | 'tp3';
  priceScaled: number;
  label: string;
  color: string;
}

export interface RenderChartParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  candles: readonly CandleRecord[];
  gaps: readonly GapSegment[];
  priceScale: number;
  style: ChartSeriesStyle;
  viewport: ChartViewport;
  indicators: readonly IndicatorPlotLine[];
  drawings: readonly DrawingObject[];
  selectedDrawingId: string | null;
  preview: DrawingPreview | null;
  replayMode: boolean;
  venueLabel: string;
  symbolLabel: string;
  priceBasisLabel: string;
  crosshair: { x: number; y: number } | null;
  cursorMode?: string;
  showVolume?: boolean;
  theme?: ThemeMode;
  activeTheme?: ChartThemePreset | null;
  timeframe?: Timeframe;
  chartSettings?: ChartSettings;
  alertLines?: readonly ChartAlertLine[];
  paperOrderLines?: readonly ChartPaperOrderLine[];
  comparisonPoints?: readonly AlignedComparisonPoint[];
  comparisonLabel?: string;
  blindMode?: boolean;
  orderFlow?: readonly OrderFlowBar[];
  newsEvents?: readonly EconomicNewsEvent[];
  replayTradeMarkers?: readonly ChartTradeMarker[];
  liquidations?: readonly ChartLiquidationMarker[];
}

/**
 * Pure Canvas 2D multi-layer renderer.
 * - Snaps wicks/bodies to device pixels so nothing blurs or drifts.
 * - Renders a dedicated bottom oscillator sub-pane when RSI/MACD/ATR/Stoch/ADX are active.
 * - Renders crosshair price & time axis tags.
 * - Draws live rubber-band preview for multi-click drawings.
 * - Draws hatched DATA GAP bands visibly whenever open-session bars are missing.
 */
export function renderChartCanvas(p: RenderChartParams): PlotRect {
  const { ctx, width, height, dpr, candles, gaps, viewport } = p;
  const themeMode: ThemeMode = p.theme ?? 'dark';
  const basePal = CHART_THEMES[themeMode];
  const at = p.activeTheme;
  const pal: ChartThemePalette = at
    ? {
        bg: at.bg,
        oscBg: at.oscBg,
        grid: at.gridColor,
        axisBorder: at.border,
        axisText: at.text,
        emptyText: at.muted,
        badgeBg: hexToRgba(at.panel2, 0.9),
        badgeText: at.text,
        crosshairLine: at.crosshair,
        crosshairTagBg: at.accent,
        crosshairTagText: at.isLight ? '#ffffff' : at.bg,
        hollowBg: at.bg,
        drawingTextFallback: at.text,
        refLine: hexToRgba(at.muted, 0.35),
      }
    : basePal;
  const cs: ChartSettings = p.chartSettings ?? defaultChartSettings(themeMode);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const priceAxisWidth = 82;
  const timeAxisHeight = 26;
  const oscIndicators = p.indicators.filter((i) => i.pane === 'oscillator');
  const oscGroupsMap = new Map<string, IndicatorPlotLine[]>();
  for (const ind of oscIndicators) {
    const key = ind.group ?? ind.id;
    const arr = oscGroupsMap.get(key);
    if (arr) arr.push(ind);
    else oscGroupsMap.set(key, [ind]);
  }
  const oscGroups = [...oscGroupsMap.values()];
  const hasOsc = oscGroups.length > 0;
  const totalChartHeight = Math.max(120, height - timeAxisHeight);
  const perOscMax = oscGroups.length === 1 ? Math.floor(totalChartHeight * 0.27) : Math.floor((totalChartHeight * 0.42) / oscGroups.length);
  const bandHeight = hasOsc ? Math.max(54, Math.min(115, perOscMax)) : 0;
  const oscHeight = bandHeight * oscGroups.length;
  const mainHeight = Math.max(110, totalChartHeight - oscHeight);

  const plot: PlotRect = {
    x: 0,
    y: 0,
    width: Math.max(100, width - priceAxisWidth),
    height: mainHeight,
    priceAxisWidth,
    timeAxisHeight,
  };

  // Layer 0: Background (Solid or Gradient from Chart Settings -> Canvas)
  if (cs.canvas.bgMode === 'gradient') {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, cs.canvas.bgColor1);
    bgGrad.addColorStop(1, cs.canvas.bgColor2);
    ctx.fillStyle = bgGrad;
  } else {
    ctx.fillStyle = cs.canvas.bgColor1;
  }
  ctx.fillRect(0, 0, width, height);

  if (candles.length === 0) {
    ctx.fillStyle = pal.emptyText;
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Loading live market candles via configured API… (pick any symbol from Search or Watchlist)', plot.width / 2, plot.height / 2);
    ctx.restore();
    return plot;
  }

  const renkoBrickPx = cs.overlays.renkoBrickSize > 0 ? cs.overlays.renkoBrickSize * 10 ** p.priceScale : 0;
  const renkoRes = p.style === 'renko' ? buildRenko(candles, renkoBrickPx) : null;
  const drawCandles =
    p.style === 'heikin_ashi'
      ? toHeikinAshi(candles)
      : p.style === 'renko' && renkoRes && renkoRes.bars.length > 0
        ? renkoRes.bars
        : candles;
  const { startIdx, endIdx, rightBarFloat } = computeVisibleRange(drawCandles.length, plot.width, viewport);
  const rawBounds = computePriceBounds(drawCandles, startIdx, endIdx, viewport);
  const isManualPrice = viewport.manualPriceMin !== null && viewport.manualPriceMax !== null;
  const spanRaw = rawBounds.max - rawBounds.min || 1;
  const bounds = isManualPrice
    ? rawBounds
    : {
        ...rawBounds,
        max: rawBounds.max + spanRaw * (Math.max(0, Math.min(35, cs.scales.topMarginPct)) / 100),
        min: rawBounds.min - spanRaw * (Math.max(0, Math.min(35, cs.scales.bottomMarginPct)) / 100),
      };

  // Watermark behind candles (Scales and Lines tab)
  if (cs.scales.showWatermark) {
    ctx.save();
    ctx.globalAlpha = Math.max(0.03, Math.min(0.45, cs.scales.watermarkOpacity / 100));
    ctx.fillStyle = themeMode === 'light' ? '#0f172a' : '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 46px system-ui, sans-serif';
    ctx.fillText(p.blindMode ? 'BLIND PRACTICE' : p.symbolLabel, plot.width / 2, plot.height / 2 - 12);
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText(p.blindMode ? 'HIDDEN' : `${p.timeframe ?? ''} · ${p.venueLabel}`.trim(), plot.width / 2, plot.height / 2 + 28);
    ctx.restore();
  }

  // Layer 1: Grid & Axes (time labels at very bottom of total chart)
  const lastCloseY = priceToY(drawCandles[drawCandles.length - 1]!.close, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
  drawGridAndAxes(ctx, plot, totalChartHeight, width, height, dpr, drawCandles, startIdx, endIdx, rightBarFloat, bounds, viewport, p.priceScale, lastCloseY, pal, cs, Boolean(p.blindMode));

  // Layer 2: Clip to main price plot area
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x, plot.y, plot.width, plot.height);
  ctx.clip();

  // Honest derived-bar badge for Heikin-Ashi / Renko
  if (p.style === 'heikin_ashi' || p.style === 'renko') {
    const text =
      p.style === 'renko'
        ? `RENKO (DERIVED · BRICK ${renkoRes ? formatScaledPrice(renkoRes.brickScaled, p.priceScale) : 'AUTO'})`
        : 'HEIKIN-ASHI (DERIVED — NOT RAW OHLC)';
    ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
    ctx.fillRect(8, plot.y + 42, 260, 17);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(text, 12, plot.y + 54);
  }

  // Toggleable: Trading Sessions & Killzones (Settings → Overlays & Features)
  if (cs.overlays.showSessions || cs.overlays.showKillzones) {
    const bands = computeSessionBands(drawCandles, startIdx, endIdx, cs.overlays.showSessions, cs.overlays.showKillzones);
    for (const b of bands) {
      const x1 = barIndexToX(b.startIdx, rightBarFloat, plot, viewport);
      const x2 = barIndexToX(b.endIdx, rightBarFloat, plot, viewport);
      const left = Math.min(x1, x2);
      const w = Math.max(4, Math.abs(x2 - x1));
      ctx.fillStyle = b.color;
      ctx.fillRect(left, plot.y, w, plot.height);
      ctx.fillStyle = themeMode === 'light' ? 'rgba(15,23,42,0.55)' : 'rgba(226,232,240,0.65)';
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(b.label, left + 3, plot.y + (b.label.includes('KZ') ? 28 : 14));
    }
  }

  // Toggleable: Key Levels (PDH/PDL, PWH/PWL, ORB)
  if (cs.overlays.showPdhPdl || cs.overlays.showPwhPwl || cs.overlays.showOrb) {
    const levels = computeKeyLevels(drawCandles, {
      pdhPdl: cs.overlays.showPdhPdl,
      pwhPwl: cs.overlays.showPwhPwl,
      orb: cs.overlays.showOrb,
      orbMinutes: cs.overlays.orbMinutes,
    });
    for (const lv of levels) {
      const y = snapCrispLine(priceToY(lv.priceScaled, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
      if (y < plot.y || y > plot.y + plot.height) continue;
      ctx.strokeStyle = lv.color;
      ctx.lineWidth = 1;
      ctx.setLineDash(lv.dash);
      ctx.beginPath();
      ctx.moveTo(plot.x, y);
      ctx.lineTo(plot.width, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = lv.color;
      ctx.font = 'bold 9px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${lv.label} ${formatScaledPrice(lv.priceScaled, p.priceScale)}`, plot.width - 6, y - 3);
    }
  }

  // Toggleable: Visible Range Volume Profile (strictly reported volume only!)
  if (cs.overlays.showVolumeProfile) {
    const vp = computeVolumeProfile(drawCandles, startIdx, endIdx, 26);
    if (!vp.available) {
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(vp.reason ?? 'VP N/A', 10, plot.y + 72);
    } else {
      const maxBarW = Math.min(130, plot.width * 0.22);
      for (const bin of vp.bins) {
        if (bin.vol <= 0) continue;
        const yTop = priceToY(bin.priceHigh, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
        const yBot = priceToY(bin.priceLow, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
        const h = Math.max(1, Math.abs(yBot - yTop) - 1);
        const y = Math.min(yTop, yBot);
        const totalW = (bin.vol / vp.maxVol) * maxBarW;
        const bullW = (bin.bullVol / bin.vol) * totalW;
        ctx.fillStyle = 'rgba(8, 153, 129, 0.30)';
        ctx.fillRect(plot.x, y, bullW, h);
        ctx.fillStyle = 'rgba(242, 54, 69, 0.30)';
        ctx.fillRect(plot.x + bullW, y, totalW - bullW, h);
      }
      for (const [price, label, color] of [
        [vp.pocPrice, 'POC', '#ef4444'],
        [vp.vahPrice, 'VAH', '#3b82f6'],
        [vp.valPrice, 'VAL', '#3b82f6'],
      ] as const) {
        const ly = snapCrispLine(priceToY(price, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
        ctx.strokeStyle = color;
        ctx.setLineDash(label === 'POC' ? [] : [4, 3]);
        ctx.beginPath();
        ctx.moveTo(plot.x, ly);
        ctx.lineTo(plot.width, ly);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(label, plot.x + 6, ly - 3);
      }
    }
  }

  // Toggleable: Non-Repainting SMC (Swings, BOS/CHoCH, FVG, Order Blocks)
  if (cs.overlays.showSmcSwings || cs.overlays.showSmcBosChoch || cs.overlays.showSmcFvg || cs.overlays.showSmcOrderBlocks) {
    const smc = computeSmc(drawCandles, 3);
    if (cs.overlays.showSmcFvg) {
      for (const z of smc.fvgs) {
        const x1 = barIndexToX(z.startIdx, rightBarFloat, plot, viewport);
        const x2 = barIndexToX(z.endIdx, rightBarFloat, plot, viewport);
        const y1 = priceToY(z.top, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
        const y2 = priceToY(z.bottom, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
        ctx.fillStyle = z.kind === 'FVG_BULL' ? 'rgba(8,153,129,0.14)' : 'rgba(242,54,69,0.14)';
        ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.max(8, Math.abs(x2 - x1)), Math.max(2, Math.abs(y2 - y1)));
      }
    }
    if (cs.overlays.showSmcOrderBlocks) {
      for (const z of smc.orderBlocks) {
        const x1 = barIndexToX(z.startIdx, rightBarFloat, plot, viewport);
        const y1 = priceToY(z.top, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
        const y2 = priceToY(z.bottom, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
        ctx.fillStyle = z.kind === 'OB_BULL' ? 'rgba(59,130,246,0.15)' : 'rgba(249,115,22,0.15)';
        ctx.strokeStyle = z.kind === 'OB_BULL' ? 'rgba(59,130,246,0.55)' : 'rgba(249,115,22,0.55)';
        ctx.fillRect(x1, Math.min(y1, y2), Math.max(20, plot.width - x1), Math.max(3, Math.abs(y2 - y1)));
        ctx.strokeRect(x1, Math.min(y1, y2), Math.max(20, plot.width - x1), Math.max(3, Math.abs(y2 - y1)));
      }
    }
    if (cs.overlays.showSmcBosChoch) {
      for (const br of smc.breaks) {
        const x1 = barIndexToX(br.fromIdx, rightBarFloat, plot, viewport);
        const x2 = barIndexToX(br.toIdx, rightBarFloat, plot, viewport);
        const y = snapCrispLine(priceToY(br.price, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
        ctx.strokeStyle = br.bullish ? '#089981' : '#f23645';
        ctx.setLineDash(br.kind === 'CHoCH' ? [3, 3] : []);
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = br.bullish ? '#089981' : '#f23645';
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(br.kind, (x1 + x2) / 2, br.bullish ? y - 3 : y + 10);
      }
    }
    if (cs.overlays.showSmcSwings) {
      for (const sw of smc.swings) {
        if (sw.idx < startIdx || sw.idx >= endIdx) continue;
        const x = barIndexToX(sw.idx, rightBarFloat, plot, viewport);
        const y = priceToY(sw.price, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
        ctx.fillStyle = sw.isHigh ? '#f23645' : '#089981';
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(sw.kind, x, sw.isHigh ? y - 6 : y + 11);
      }
    }
  }

  // Toggleable: Economic News Event Flags
  if (cs.overlays.showNewsMarkers && p.newsEvents && p.newsEvents.length > 0) {
    for (const ev of p.newsEvents) {
      const idx = timeToBarIndex(drawCandles, ev.utcTs);
      if (idx < startIdx - 1 || idx > endIdx + 1) continue;
      const x = snapCrispLine(barIndexToX(idx, rightBarFloat, plot, viewport), dpr);
      const clr = ev.impact === 'high' ? '#ef4444' : ev.impact === 'medium' ? '#f59e0b' : '#3b82f6';
      ctx.strokeStyle = hexToRgba(clr, 65);
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, plot.y);
      ctx.lineTo(x, plot.y + plot.height);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = clr;
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${ev.currency} ${ev.title.slice(0, 14)}`, x + 3, plot.y + plot.height - 8);
    }
  }

  // Visible MISSING_DATA_GAP bands (controlled by Alerts & Events tab; ON by default)
  if (cs.alertsEvents.showGapBands) {
    for (const g of gaps) {
      if (g.kind !== 'MISSING_DATA_GAP') continue;
      const x1 = barIndexToX(timeToBarIndex(candles, g.start_utc), rightBarFloat, plot, viewport);
      const x2 = barIndexToX(timeToBarIndex(candles, g.end_utc), rightBarFloat, plot, viewport);
      if (x2 < 0 || x1 > plot.width) continue;
      const left = Math.min(x1, x2);
      const bandW = Math.max(6, Math.abs(x2 - x1));
      ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.fillRect(left, plot.y, bandW, plot.height);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(snapCrispLine(left, dpr), plot.y, bandW, plot.height);
      ctx.setLineDash([]);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.fillText(`GAP (${g.missing_bar_count})`, left + 4, plot.y + 18);
    }
  }

  // Toggleable: Footprint Delta badges from real CryptoHFTData ticks
  if (cs.overlays.showFootprintClusters && p.orderFlow && p.orderFlow.length > 0) {
    const flowByTs = new Map<number, OrderFlowBar>();
    for (const f of p.orderFlow) flowByTs.set(f.utcTs, f);
    ctx.font = 'bold 8px ui-monospace, monospace';
    ctx.textAlign = 'center';
    for (let i = startIdx; i < endIdx; i++) {
      const c = drawCandles[i]!;
      const f = flowByTs.get(c.open_time_utc);
      if (!f) continue;
      const x = barIndexToX(i, rightBarFloat, plot, viewport);
      const y = priceToY(f.delta >= 0 ? c.high : c.low, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
      ctx.fillStyle = f.delta >= 0 ? '#089981' : '#f23645';
      ctx.fillText(`${f.delta >= 0 ? '+' : ''}${f.delta.toFixed(1)}`, x, f.delta >= 0 ? y - 5 : y + 10);
    }
  }

  // Toggleable: Replay Trade Execution Markers (▲ BUY / ▼ SELL / ✕ EXIT)
  if (cs.overlays.showReplayTradeMarkers && p.replayTradeMarkers && p.replayTradeMarkers.length > 0) {
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    for (const m of p.replayTradeMarkers) {
      const idx = timeToBarIndex(drawCandles, m.utcTs);
      if (idx < startIdx - 1 || idx > endIdx + 1) continue;
      const x = barIndexToX(idx, rightBarFloat, plot, viewport);
      const y = priceToY(m.priceScaled, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
      if (m.kind === 'buy') {
        ctx.fillStyle = '#089981';
        ctx.fillText('▲', x, y + 14);
        ctx.fillText(m.label, x, y + 24);
      } else if (m.kind === 'sell') {
        ctx.fillStyle = '#f23645';
        ctx.fillText('▼', x, y - 8);
        ctx.fillText(m.label, x, y - 18);
      } else {
        ctx.fillStyle = '#f59e0b';
        ctx.fillText(`✕ ${m.label}`, x, y - 8);
      }
    }
  }

  // Toggleable: Liquidation markers from CryptoHFTData derivatives
  if (cs.overlays.showLiquidations && p.liquidations && p.liquidations.length > 0) {
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.textAlign = 'center';
    for (const liq of p.liquidations) {
      const idx = timeToBarIndex(drawCandles, liq.utcTs);
      if (idx < startIdx - 1 || idx > endIdx + 1) continue;
      const x = barIndexToX(idx, rightBarFloat, plot, viewport);
      const y = priceToY(liq.value * 10 ** p.priceScale, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
      ctx.fillStyle = '#ec4899';
      ctx.fillText('◆ LIQ', x, y);
    }
  }

  // Optional volume histogram along bottom 21% of main plot (TradingView style)
  if (p.showVolume) {
    let maxVol = 0;
    for (let i = startIdx; i < endIdx; i++) {
      const v = drawCandles[i]!.volume;
      if (v !== null && v > maxVol) maxVol = v;
    }
    if (maxVol > 0) {
      const volHeight = plot.height * 0.21;
      const bodyW = Math.max(1, viewport.barSpacingPx * 0.72);
      for (let i = startIdx; i < endIdx; i++) {
        const c = candles[i]!;
        if (c.volume === null) continue;
        const x = snapPixel(barIndexToX(i, rightBarFloat, plot, viewport) - bodyW / 2, dpr);
        const h = (c.volume / maxVol) * volHeight;
        ctx.fillStyle = c.close >= c.open ? hexToRgba(cs.symbol.bodyUp, 40) : hexToRgba(cs.symbol.bodyDown, 40);
        ctx.fillRect(x, plot.y + plot.height - h, bodyW, h);
      }
    }
  }

  // Layer 3: Price Series (fully styled from Symbol tab)
  const span = endIdx - startIdx;
  const candleAlpha = Math.max(0.1, Math.min(1, cs.symbol.candleOpacity / 100));
  ctx.save();
  ctx.globalAlpha = candleAlpha;
  if (p.style === 'line' || p.style === 'area') {
    ctx.beginPath();
    for (let i = startIdx; i < endIdx; i++) {
      const c = drawCandles[i]!;
      const x = barIndexToX(i, rightBarFloat, plot, viewport);
      const y = priceToY(c.close, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
      if (i === startIdx) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = cs.symbol.lineColor;
    ctx.lineWidth = 1.75;
    ctx.stroke();
    if (p.style === 'area' && span > 0) {
      const lastX = barIndexToX(endIdx - 1, rightBarFloat, plot, viewport);
      const firstX = barIndexToX(startIdx, rightBarFloat, plot, viewport);
      ctx.lineTo(lastX, plot.y + plot.height);
      ctx.lineTo(firstX, plot.y + plot.height);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, plot.y, 0, plot.y + plot.height);
      grad.addColorStop(0, hexToRgba(cs.symbol.lineColor, cs.symbol.areaFillOpacity));
      grad.addColorStop(1, hexToRgba(cs.symbol.lineColor, 0));
      ctx.fillStyle = grad;
      ctx.fill();
    }
  } else if (span > plot.width * 1.4) {
    const buckets = buildVisualEnvelope(drawCandles, startIdx, endIdx, Math.floor(plot.width));
    for (const b of buckets) {
      const x = snapCrispLine(barIndexToX((b.startIndex + b.endIndex) / 2, rightBarFloat, plot, viewport), dpr);
      const yHi = priceToY(b.high, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
      const yLo = priceToY(b.low, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
      ctx.strokeStyle = b.close >= b.open ? cs.symbol.wickUp : cs.symbol.wickDown;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, yHi);
      ctx.lineTo(x, yLo);
      ctx.stroke();
    }
  } else {
    const bodyW = Math.max(1, Math.floor(viewport.barSpacingPx * 0.72 * dpr) / dpr);
    for (let i = startIdx; i < endIdx; i++) {
      const c = drawCandles[i]!;
      const cx = snapCrispLine(barIndexToX(i, rightBarFloat, plot, viewport), dpr);
      const yO = snapPixel(priceToY(c.open, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
      const yC = snapPixel(priceToY(c.close, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
      const yH = snapPixel(priceToY(c.high, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
      const yL = snapPixel(priceToY(c.low, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
      const bull = c.close >= c.open;
      const bodyColor = bull ? cs.symbol.bodyUp : cs.symbol.bodyDown;
      const borderColor = bull ? cs.symbol.borderUp : cs.symbol.borderDown;
      const wickColor = bull ? cs.symbol.wickUp : cs.symbol.wickDown;

      ctx.strokeStyle = wickColor;
      ctx.lineWidth = 1;

      if (p.style === 'bars') {
        const tick = Math.max(2, bodyW / 2);
        ctx.beginPath();
        ctx.moveTo(cx, yH);
        ctx.lineTo(cx, yL);
        ctx.moveTo(cx - tick, yO);
        ctx.lineTo(cx, yO);
        ctx.moveTo(cx, yC);
        ctx.lineTo(cx + tick, yC);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(cx, yH);
        ctx.lineTo(cx, yL);
        ctx.stroke();

        const top = Math.min(yO, yC);
        const h = Math.max(1, Math.abs(yC - yO));
        const bx = snapPixel(cx - bodyW / 2, dpr);
        if (p.style === 'hollow_candles' && bull) {
          ctx.fillStyle = cs.canvas.bgColor1;
          ctx.fillRect(bx, top, bodyW, h);
          ctx.strokeStyle = borderColor;
          ctx.strokeRect(bx, top, bodyW, h);
        } else {
          ctx.fillStyle = bodyColor;
          ctx.fillRect(bx, top, bodyW, h);
          if (borderColor !== bodyColor) {
            ctx.strokeStyle = borderColor;
            ctx.strokeRect(bx, top, bodyW, h);
          }
        }
      }
      if (c.quality_flag === 'partial_bar') {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.78)';
        ctx.fillRect(snapPixel(cx - 2, dpr), yH - 4, 4, 2);
      }
    }
  }
  ctx.restore();

  // Layer 4: Overlay Indicators (respecting Visual Order zOrder!)
  const orderedIndicators = [...p.indicators].sort((a, b) => (a.zOrder ?? 0) - (b.zOrder ?? 0));
  for (const ind of orderedIndicators) {
    if (ind.pane !== 'overlay') continue;
    ctx.beginPath();
    let started = false;
    for (let i = startIdx; i < endIdx; i++) {
      const val = ind.values[i];
      if (val === null || val === undefined || !Number.isFinite(val)) {
        started = false;
        continue;
      }
      const x = barIndexToX(i, rightBarFloat, plot, viewport);
      const y = priceToY(val, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = ind.color;
    ctx.lineWidth = ind.width ?? 1.5;
    ctx.stroke();
  }

  // Layer 5: Market-Coordinate Anchored Drawings (strictly respecting per-timeframe visibility!)
  const orderedDrawings = [...p.drawings].sort((a, b) => a.z_index - b.z_index);
  for (const d of orderedDrawings) {
    if (!d.visible) continue;
    const styleCfg = parseDrawingStyle(d, themeMode);
    if (!isDrawingVisibleForTimeframe(styleCfg, p.timeframe)) continue;
    drawPrimitive(ctx, d, candles, rightBarFloat, plot, viewport, bounds, dpr, d.id === p.selectedDrawingId, p.priceScale, false, themeMode, pal);
  }

  // Layer 5b: Live rubber-band preview while placing multi-point drawings
  if (p.preview && p.preview.anchors.length > 0 && p.preview.hoverAnchor) {
    const ghost: DrawingObject = {
      id: '__preview__',
      schema_version: 1,
      kind: p.preview.kind,
      venue: p.venueLabel,
      symbol: p.symbolLabel,
      folder_id: null,
      z_index: 9999,
      locked: false,
      visible: true,
      sync_across_layout: false,
      anchors: p.preview.kind === 'brush' ? [...p.preview.anchors] : [...p.preview.anchors, p.preview.hoverAnchor],
      style_json: '{"color":"#2962ff","width":1.5}',
      label: p.preview.kind === 'text_callout' ? 'Note' : null,
    };
    drawPrimitive(ctx, ghost, candles, rightBarFloat, plot, viewport, bounds, dpr, true, p.priceScale, true, themeMode, pal);
  }

  ctx.restore(); // end main plot clip

  // Layer 5c: Independent Stacked Oscillator Sub-Panes (zero scale squashing!)
  if (hasOsc) {
    let curTop = totalChartHeight - oscHeight;
    for (const grp of oscGroups) {
      drawOscillatorSubPane(
        ctx,
        plot,
        curTop,
        bandHeight,
        width,
        dpr,
        grp,
        startIdx,
        endIdx,
        rightBarFloat,
        viewport,
        pal,
      );
      curTop += bandHeight;
    }
  }

  // Layer 6: High/Low, Prev Close, Alert Lines, Last Price Line & Countdown
  if (cs.scales.showHighLowLines && endIdx > startIdx) {
    let hi = -Infinity;
    let lo = Infinity;
    for (let i = startIdx; i < endIdx; i++) {
      const c = drawCandles[i]!;
      if (c.high > hi) hi = c.high;
      if (c.low < lo) lo = c.low;
    }
    for (const [val, lbl, clr] of [
      [hi, 'HI', '#26a69a'],
      [lo, 'LO', '#ef5350'],
    ] as const) {
      const y = snapCrispLine(priceToY(val, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
      if (y >= plot.y && y <= plot.y + plot.height) {
        ctx.strokeStyle = hexToRgba(clr, 50);
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.moveTo(plot.x, y);
        ctx.lineTo(plot.x + plot.width, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = clr;
        ctx.font = '9px ui-monospace, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${lbl} ${formatScaledPrice(Math.round(val), p.priceScale)}`, plot.width - 4, y - 2);
      }
    }
  }

  if (cs.scales.showPrevCloseLine && drawCandles.length >= 2) {
    const prevClose = drawCandles[drawCandles.length - 2]!.close;
    const py = snapCrispLine(priceToY(prevClose, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
    if (py >= plot.y && py <= plot.y + plot.height) {
      ctx.strokeStyle = hexToRgba('#94a3b8', 65);
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(plot.x, py);
      ctx.lineTo(plot.x + plot.width, py);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (cs.alertsEvents.showAlertLines && p.alertLines && p.alertLines.length > 0) {
    for (const al of p.alertLines) {
      const ay = snapCrispLine(priceToY(al.threshold_scaled, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
      if (ay < plot.y || ay > plot.y + plot.height) continue;
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.setLineDash([6, 3]);
      ctx.beginPath();
      ctx.moveTo(plot.x, ay);
      ctx.lineTo(plot.x + plot.width, ay);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 9.5px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`🔔 ${al.label.slice(0, 28)}`, plot.x + 8, ay - 3);
    }
  }

  // Draggable Paper Order Entry / SL / TP1 / TP2 / TP3 lines
  if (p.paperOrderLines && p.paperOrderLines.length > 0) {
    for (const ol of p.paperOrderLines) {
      const oy = snapCrispLine(priceToY(ol.priceScaled, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
      if (oy < plot.y || oy > plot.y + plot.height) continue;
      ctx.strokeStyle = ol.color;
      ctx.lineWidth = ol.field === 'entry' ? 1.5 : 1.25;
      ctx.setLineDash(ol.field === 'entry' ? [4, 2] : [6, 3]);
      ctx.beginPath();
      ctx.moveTo(plot.x, oy);
      ctx.lineTo(plot.x + plot.width, oy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = 'bold 9.5px ui-monospace, monospace';
      const tag = `${ol.label} ${formatScaledPrice(ol.priceScaled, p.priceScale)}`;
      const tw = ctx.measureText(tag).width + 10;
      ctx.fillStyle = ol.color;
      ctx.fillRect(plot.x + plot.width - tw - 4, oy - 9, tw, 15);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, plot.x + plot.width - tw + 1, oy - 1.5);
    }
  }

  // Dual-Symbol Comparison normalized % overlay (e.g., DXY / EURUSD / ETHUSDT)
  if (cs.overlays.showComparisonOverlay && p.comparisonPoints && p.comparisonPoints.length >= 2) {
    const visPts = p.comparisonPoints.filter((pt) => pt.baseIdx >= startIdx && pt.baseIdx < endIdx);
    if (visPts.length >= 2) {
      let minPct = Infinity;
      let maxPct = -Infinity;
      for (const pt of visPts) {
        if (pt.compPct < minPct) minPct = pt.compPct;
        if (pt.compPct > maxPct) maxPct = pt.compPct;
      }
      const pSpan = maxPct - minPct || 1;
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      visPts.forEach((pt, i) => {
        const cx = barIndexToX(pt.baseIdx, rightBarFloat, plot, viewport);
        const t = (pt.compPct - minPct) / pSpan;
        const cy = plot.y + plot.height - 20 - t * Math.max(40, plot.height - 40);
        if (i === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
      const lastPt = visPts[visPts.length - 1]!;
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(
        `${p.comparisonLabel ?? 'COMP'} ${lastPt.compPct >= 0 ? '+' : ''}${lastPt.compPct.toFixed(2)}%`,
        plot.x + plot.width - 8,
        plot.y + 18,
      );
      ctx.restore();
    }
  }

  const last = drawCandles[drawCandles.length - 1]!;
  const lastY = snapCrispLine(priceToY(last.close, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted)), dpr);
  const lastColor = last.close >= last.open ? cs.symbol.bodyUp : cs.symbol.bodyDown;
  if (lastY >= plot.y && lastY <= plot.y + plot.height) {
    if (cs.scales.showLastPriceLine) {
      ctx.strokeStyle = lastColor;
      ctx.setLineDash([1.5, 2]);
      ctx.beginPath();
      ctx.moveTo(plot.x, lastY);
      ctx.lineTo(plot.x + plot.width, lastY);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (cs.scales.showLastPriceLabel) {
      const showCd = cs.scales.showCountdown && !p.replayMode;
      ctx.fillStyle = lastColor;
      ctx.fillRect(plot.width, lastY - 9, priceAxisWidth, showCd ? 30 : 18);
      ctx.fillStyle = '#ffffff';
      ctx.font = '600 11px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(formatScaledPrice(Math.round(last.close), p.priceScale), plot.width + 6, lastY + 4);
      if (showCd) {
        const dur = timeframeDurationMs(p.timeframe);
        const remMs = Math.max(0, last.open_time_utc + dur - Date.now());
        const remSec = Math.floor(remMs / 1000);
        const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
        const ss = String(remSec % 60).padStart(2, '0');
        ctx.font = '9.5px ui-monospace, monospace';
        ctx.fillText(remMs > 0 ? `${mm}:${ss}` : 'closed', plot.width + 6, lastY + 17);
      }
    }
  }

  // Layer 7: Honest Status Badges (cleanly tucked below inline status line)
  let badgeX = 12;
  const badgeY = cs.statusLine.showSymbolBadge ? 50 : 10;
  const drawBadge = (label: string, bg: string, fg: string) => {
    ctx.font = '600 9.5px system-ui, sans-serif';
    const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = bg;
    ctx.fillRect(badgeX, badgeY, w, 17);
    ctx.fillStyle = fg;
    ctx.textAlign = 'left';
    ctx.fillText(label, badgeX + 6, badgeY + 12);
    badgeX += w + 6;
  };
  if (p.replayMode) drawBadge('REPLAY — NO LOOK-AHEAD', 'rgba(41,98,255,0.14)', themeMode === 'light' ? '#2962ff' : '#93b4ff');
  if (p.style === 'heikin_ashi') drawBadge('SYNTHETIC: HEIKIN ASHI', 'rgba(245,158,11,0.18)', themeMode === 'light' ? '#b45309' : '#fbbf24');
  if (gaps.some((g) => g.kind === 'MISSING_DATA_GAP')) drawBadge('DATA GAP DETECTED', 'rgba(245,158,11,0.2)', themeMode === 'light' ? '#b45309' : '#fbbf24');
  if (cs.alertsEvents.showRepaintBadge && p.indicators.some((i) => i.repaintRisk)) drawBadge('REPAINT RISK', 'rgba(242,54,69,0.15)', themeMode === 'light' ? '#d32f2f' : '#fca5a5');

  // Layer 8: Crosshair / Cursor Modes + Axis Price & Time Tags
  if (p.crosshair && p.crosshair.x >= 0 && p.crosshair.x <= plot.width && p.crosshair.y >= 0 && p.crosshair.y <= totalChartHeight) {
    const cx = snapCrispLine(p.crosshair.x, dpr);
    const cy = snapCrispLine(p.crosshair.y, dpr);
    const cm = p.cursorMode ?? 'cursor_cross';
    if (cm === 'cursor_cross' || cm === 'cursor_magic') {
      ctx.strokeStyle = cm === 'cursor_magic' ? '#38bdf8' : cs.canvas.crosshairColor;
      ctx.setLineDash(lineDashForStyle(cs.canvas.crosshairStyle, 1));
      ctx.beginPath();
      ctx.moveTo(cx, plot.y);
      ctx.lineTo(cx, totalChartHeight);
      ctx.moveTo(plot.x, cy);
      ctx.lineTo(plot.x + plot.width, cy);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (cm === 'cursor_demo') {
      ctx.save();
      ctx.fillStyle = 'rgba(244,63,94,0.22)';
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (cm === 'cursor_magic') {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Price label on right axis when hovering main price pane
    if (p.crosshair.y <= plot.height) {
      const hoverPrice = yToPrice(p.crosshair.y, bounds, plot, viewport.priceScaleMode, Boolean(viewport.inverted));
      const priceLabel =
        viewport.priceScaleMode === 'percent'
          ? `${(((hoverPrice - bounds.base) / Math.abs(bounds.base)) * 100).toFixed(2)}%`
          : formatScaledPrice(Math.round(hoverPrice), p.priceScale);
      ctx.fillStyle = pal.crosshairTagBg;
      ctx.fillRect(plot.width, cy - 9, priceAxisWidth, 18);
      ctx.fillStyle = pal.crosshairTagText;
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(priceLabel, plot.width + 6, cy + 4);
    }

    // Time label on bottom axis
    const barIdx = Math.max(0, Math.min(candles.length - 1, xToBarIndex(p.crosshair.x, rightBarFloat, plot, viewport)));
    const dt = new Date(candles[barIdx]!.open_time_utc);
    const tLabel = p.blindMode
      ? `Bar #${barIdx + 1}`
      : `${String(dt.getUTCFullYear()).slice(2)}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')} ${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}`;
    const tw = 96;
    const tx = Math.max(0, Math.min(plot.width - tw, cx - tw / 2));
    ctx.fillStyle = pal.crosshairTagBg;
    ctx.fillRect(tx, totalChartHeight, tw, timeAxisHeight - 2);
    ctx.fillStyle = pal.crosshairTagText;
    ctx.font = 'bold 10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(tLabel, tx + tw / 2, totalChartHeight + 16);
  }

  ctx.restore();
  return plot;
}

function drawOscillatorSubPane(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  topY: number,
  oscHeight: number,
  width: number,
  dpr: number,
  oscIndicators: readonly IndicatorPlotLine[],
  startIdx: number,
  endIdx: number,
  rightBarFloat: number,
  viewport: ChartViewport,
  pal: ChartThemePalette,
): void {
  const bottomY = topY + oscHeight;
  ctx.fillStyle = pal.oscBg;
  ctx.fillRect(0, topY, width, oscHeight);

  // Separator line
  ctx.strokeStyle = pal.axisBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, snapCrispLine(topY, dpr));
  ctx.lineTo(width, snapCrispLine(topY, dpr));
  ctx.stroke();

  // Compute combined min/max ONLY for this oscillator group!
  let lo = Infinity;
  let hi = -Infinity;
  for (const ind of oscIndicators) {
    for (let i = startIdx; i < endIdx; i++) {
      const v = ind.values[i];
      if (v !== null && v !== undefined && Number.isFinite(v)) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    if (ind.refLines) {
      for (const r of ind.refLines) {
        if (r < lo) lo = r;
        if (r > hi) hi = r;
      }
    }
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    lo = 0;
    hi = 100;
  }
  if (hi === lo) {
    lo -= 1;
    hi += 1;
  }
  const pad = (hi - lo) * 0.14;
  lo -= pad;
  hi += pad;

  const toY = (v: number) => bottomY - ((v - lo) / (hi - lo)) * oscHeight;
  const fmt = (v: number) => (Math.abs(hi - lo) < 10 ? v.toFixed(2) : v.toFixed(1));

  // Reference lines (only label if not overlapping top/bottom bounds!)
  const drawnRefs = new Set<number>();
  for (const ind of oscIndicators) {
    for (const ref of ind.refLines ?? []) {
      if (drawnRefs.has(ref)) continue;
      drawnRefs.add(ref);
      const ry = snapCrispLine(toY(ref), dpr);
      ctx.strokeStyle = pal.refLine;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(plot.width, ry);
      ctx.stroke();
      ctx.setLineDash([]);
      if (ry > topY + 18 && ry < bottomY - 18) {
        ctx.fillStyle = pal.axisText;
        ctx.font = '10px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(String(ref), plot.width + 6, ry + 3);
      }
    }
  }

  // Min / max axis labels cleanly inside band bounds
  ctx.fillStyle = pal.axisText;
  ctx.font = '10px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(fmt(hi), plot.width + 6, topY + 11);
  ctx.fillText(fmt(lo), plot.width + 6, bottomY - 4);

  // Clip & draw series
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, topY, plot.width, oscHeight);
  ctx.clip();

  for (const ind of oscIndicators) {
    if (ind.kind === 'histogram') {
      const zeroY = toY(0);
      const w = Math.max(1, viewport.barSpacingPx * 0.55);
      for (let i = startIdx; i < endIdx; i++) {
        const v = ind.values[i];
        if (v === null || v === undefined || !Number.isFinite(v)) continue;
        const x = snapPixel(barIndexToX(i, rightBarFloat, plot, viewport) - w / 2, dpr);
        const y = toY(v);
        ctx.fillStyle = v >= 0 ? 'rgba(38,166,154,0.58)' : 'rgba(239,83,80,0.58)';
        ctx.fillRect(x, Math.min(y, zeroY), w, Math.max(1, Math.abs(y - zeroY)));
      }
      continue;
    }

    ctx.beginPath();
    let started = false;
    for (let i = startIdx; i < endIdx; i++) {
      const v = ind.values[i];
      if (v === null || v === undefined || !Number.isFinite(v)) {
        started = false;
        continue;
      }
      const x = barIndexToX(i, rightBarFloat, plot, viewport);
      const y = toY(v);
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = ind.color;
    ctx.lineWidth = ind.width ?? 1.4;
    ctx.stroke();
  }
  ctx.restore();

  // Crisp legend top-left
  let lx = 10;
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'left';
  for (const ind of oscIndicators) {
    ctx.fillStyle = ind.color;
    const lastVal = ind.values[endIdx - 1];
    const decimals = Math.abs(hi - lo) < 5 ? 3 : 2;
    const text = `${ind.title}: ${lastVal !== null && lastVal !== undefined && Number.isFinite(lastVal) ? lastVal.toFixed(decimals) : 'N/A'}`;
    ctx.fillText(text, lx, topY + 12);
    lx += ctx.measureText(text).width + 12;
  }
}

function drawGridAndAxes(
  ctx: CanvasRenderingContext2D,
  plot: PlotRect,
  totalChartHeight: number,
  width: number,
  height: number,
  dpr: number,
  candles: readonly CandleRecord[],
  startIdx: number,
  endIdx: number,
  rightBarFloat: number,
  bounds: { min: number; max: number; base: number },
  vp: ChartViewport,
  priceScale: number,
  lastCloseY: number,
  pal: ChartThemePalette,
  cs: ChartSettings,
  blindMode = false,
): void {
  const showHorz = cs.canvas.gridMode === 'both' || cs.canvas.gridMode === 'horz';
  const showVert = cs.canvas.gridMode === 'both' || cs.canvas.gridMode === 'vert';
  ctx.strokeStyle = hexToRgba(cs.canvas.gridColor, 65);
  ctx.lineWidth = 1;
  ctx.fillStyle = pal.axisText;
  ctx.font = '11px ui-monospace, monospace';

  // Horizontal price lines
  const rows = 6;
  ctx.textAlign = 'left';
  for (let r = 0; r <= rows; r++) {
    const y = snapCrispLine(plot.y + (plot.height * r) / rows, dpr);
    const val = vp.inverted
      ? bounds.min + ((bounds.max - bounds.min) * r) / rows
      : bounds.max - ((bounds.max - bounds.min) * r) / rows;
    if (showHorz) {
      ctx.beginPath();
      ctx.moveTo(plot.x, y);
      ctx.lineTo(plot.x + plot.width, y);
      ctx.stroke();
    }
    const label =
      vp.priceScaleMode === 'percent'
        ? `${(((val - bounds.base) / Math.abs(bounds.base)) * 100).toFixed(2)}%`
        : formatScaledPrice(Math.round(val), priceScale);
    if (y >= plot.y + 10 && y <= plot.y + plot.height - 6 && Math.abs(y - lastCloseY) > 16) {
      ctx.fillText(label, plot.width + 6, y + 4);
    }
  }
  if (vp.inverted) {
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.fillText('INV', plot.width + 6, plot.y + 10);
    ctx.fillStyle = pal.axisText;
    ctx.font = '11px ui-monospace, monospace';
  }

  // Vertical time lines
  const step = Math.max(1, Math.ceil((endIdx - startIdx) / 7));
  ctx.textAlign = 'center';
  for (let i = startIdx; i < endIdx; i += step) {
    const c = candles[i]!;
    const x = snapCrispLine(barIndexToX(i, rightBarFloat, plot, vp), dpr);
    if (showVert) {
      ctx.beginPath();
      ctx.moveTo(x, plot.y);
      ctx.lineTo(x, totalChartHeight);
      ctx.stroke();
    }
    const dt = new Date(c.open_time_utc);
    const label = blindMode
      ? `#${i + 1}`
      : `${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${String(dt.getUTCDate()).padStart(2, '0')} ${String(dt.getUTCHours()).padStart(2, '0')}:${String(dt.getUTCMinutes()).padStart(2, '0')}`;
    ctx.fillText(label, x, height - 8);
  }

  // Axis borders
  ctx.strokeStyle = cs.canvas.axisBorderColor;
  ctx.beginPath();
  ctx.moveTo(snapCrispLine(plot.width, dpr), 0);
  ctx.lineTo(snapCrispLine(plot.width, dpr), height);
  ctx.moveTo(0, snapCrispLine(totalChartHeight, dpr));
  ctx.lineTo(width, snapCrispLine(totalChartHeight, dpr));
  ctx.stroke();
}

function drawStyledTextLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  style: ReturnType<typeof parseDrawingStyle>,
  pal: ChartThemePalette,
): void {
  const trimmed = text.trim();
  if (!trimmed) return;
  const t = style.text;
  const fontPrefix = `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}`;
  ctx.font = `${fontPrefix}${t.fontSize}px ${t.fontFamily}`;
  ctx.textAlign = t.alignH;
  ctx.textBaseline = t.alignV === 'top' ? 'bottom' : t.alignV === 'bottom' ? 'top' : 'middle';
  const metrics = ctx.measureText(trimmed);
  const padX = 6;
  const padY = 4;
  const boxW = metrics.width + padX * 2;
  const boxH = t.fontSize + padY * 2;
  let bx = x;
  if (t.alignH === 'center') bx = x - boxW / 2;
  else if (t.alignH === 'right') bx = x - boxW;
  let by = y;
  if (t.alignV === 'top') by = y - boxH;
  else if (t.alignV === 'middle') by = y - boxH / 2;

  if (t.boxFill) {
    ctx.fillStyle = t.boxFillColor;
    ctx.fillRect(bx, by, boxW, boxH);
  }
  if (t.boxBorder) {
    ctx.strokeStyle = t.boxBorderColor;
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    ctx.strokeRect(bx, by, boxW, boxH);
  }
  ctx.fillStyle = t.color || pal.drawingTextFallback;
  const tx = t.alignH === 'left' ? bx + padX : t.alignH === 'right' ? bx + boxW - padX : bx + boxW / 2;
  const ty = t.alignV === 'top' ? by + boxH - padY : t.alignV === 'bottom' ? by + padY : by + boxH / 2;
  ctx.fillText(trimmed, tx, ty);
  ctx.textBaseline = 'alphabetic';
}

function drawPrimitive(
  ctx: CanvasRenderingContext2D,
  d: DrawingObject,
  candles: readonly CandleRecord[],
  rightBarFloat: number,
  plot: PlotRect,
  vp: ChartViewport,
  bounds: { min: number; max: number; base: number },
  dpr: number,
  selected: boolean,
  priceScale: number,
  isPreview: boolean,
  themeMode: ThemeMode,
  pal: ChartThemePalette,
): void {
  const pts = d.anchors.map((a) => ({
    x: barIndexToX(timeToBarIndex(candles, a.utc_ts), rightBarFloat, plot, vp),
    y: priceToY(a.scaled_price, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted)),
    anchor: a,
  }));
  if (pts.length === 0) return;

  const cfg = parseDrawingStyle(d, themeMode);
  const strokeColor = cfg.color;
  const strokeW = selected ? Math.max(cfg.width + 0.6, cfg.width) : cfg.width;
  const dash = isPreview ? [5, 4] : lineDashForStyle(cfg.lineStyle, strokeW);

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = strokeW;
  ctx.setLineDash(dash);

  const p0 = pts[0]!;
  const p1 = pts[1] ?? p0;

  const handledExtended = renderExtendedDrawing({
    ctx,
    d,
    pts,
    candles,
    plot,
    vp,
    bounds,
    cfg,
    strokeColor,
    strokeW,
    priceScale,
    themeMode,
    axisTextColor: pal.axisText,
    hexToRgba,
    drawLabel: (lx, ly, txt) => drawStyledTextLabel(ctx, lx, ly, txt, cfg, pal),
  });

  if (handledExtended) {
    // Handles rendered below
  } else if (d.kind === 'horizontal_line' || d.kind === 'horizontal_ray') {
    const y = snapCrispLine(p0.y, dpr);
    const sx = d.kind === 'horizontal_ray' && !cfg.extendLeft ? p0.x : plot.x;
    const ex = d.kind === 'horizontal_ray' && !cfg.extendRight ? p1.x : plot.x + plot.width;
    ctx.beginPath();
    ctx.moveTo(sx, y);
    ctx.lineTo(ex, y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (cfg.showPriceLabel) {
      ctx.fillStyle = strokeColor;
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(formatScaledPrice(p0.anchor.scaled_price, priceScale), plot.width - 6, y - 4);
    }
    if (cfg.text.text.trim()) {
      const lx = cfg.text.alignH === 'left' ? sx + 8 : cfg.text.alignH === 'right' ? ex - 8 : (sx + ex) / 2;
      drawStyledTextLabel(ctx, lx, y - 2, cfg.text.text, cfg, pal);
    }
  } else if (d.kind === 'vertical_line') {
    const x = snapCrispLine(p0.x, dpr);
    ctx.beginPath();
    ctx.moveTo(x, plot.y);
    ctx.lineTo(x, plot.y + plot.height);
    ctx.stroke();
    ctx.setLineDash([]);
    if (cfg.text.text.trim()) {
      drawStyledTextLabel(ctx, x + 6, plot.y + 34, cfg.text.text, { ...cfg, text: { ...cfg.text, alignH: 'left' } }, pal);
    }
  } else if (d.kind === 'crossline') {
    const x = snapCrispLine(p0.x, dpr);
    const y = snapCrispLine(p0.y, dpr);
    ctx.beginPath();
    ctx.moveTo(x, plot.y);
    ctx.lineTo(x, plot.y + plot.height);
    ctx.moveTo(plot.x, y);
    ctx.lineTo(plot.width, y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (cfg.showPriceLabel) {
      ctx.fillStyle = strokeColor;
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(formatScaledPrice(p0.anchor.scaled_price, priceScale), plot.width - 6, y - 4);
    }
    if (cfg.text.text.trim()) {
      drawStyledTextLabel(ctx, x + 6, y - 6, cfg.text.text, { ...cfg, text: { ...cfg.text, alignH: 'left' } }, pal);
    }
  } else if (d.kind === 'rectangle') {
    const left = Math.min(p0.x, p1.x);
    const top = Math.min(p0.y, p1.y);
    const w = Math.abs(p1.x - p0.x);
    const h = Math.abs(p1.y - p0.y);
    if (cfg.fillEnabled && cfg.fillOpacity > 0) {
      ctx.fillStyle = hexToRgba(cfg.fillColor, cfg.fillOpacity);
      ctx.fillRect(left, top, w, h);
    }
    ctx.strokeRect(left, top, w, h);
    if (cfg.showMidline) {
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(left, top + h / 2);
      ctx.lineTo(left + w, top + h / 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (cfg.text.text.trim()) {
      drawStyledTextLabel(ctx, left + w / 2, top + h / 2, cfg.text.text, cfg, pal);
    }
  } else if (d.kind === 'ellipse') {
    ctx.beginPath();
    ctx.ellipse(
      (p0.x + p1.x) / 2,
      (p0.y + p1.y) / 2,
      Math.max(2, Math.abs(p1.x - p0.x) / 2),
      Math.max(2, Math.abs(p1.y - p0.y) / 2),
      0,
      0,
      Math.PI * 2,
    );
    if (cfg.fillEnabled && cfg.fillOpacity > 0) {
      ctx.fillStyle = hexToRgba(cfg.fillColor, cfg.fillOpacity);
      ctx.fill();
    }
    ctx.stroke();
    ctx.setLineDash([]);
    if (cfg.text.text.trim()) {
      drawStyledTextLabel(ctx, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2, cfg.text.text, cfg, pal);
    }
  } else if (d.kind === 'brush') {
    if (pts.length >= 2) {
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pts[0]!.x, pts[0]!.y);
      if (cfg.brushSmooth && pts.length > 2) {
        for (let i = 1; i < pts.length - 1; i++) {
          const midX = (pts[i]!.x + pts[i + 1]!.x) / 2;
          const midY = (pts[i]!.y + pts[i + 1]!.y) / 2;
          ctx.quadraticCurveTo(pts[i]!.x, pts[i]!.y, midX, midY);
        }
        const lastPt = pts[pts.length - 1]!;
        ctx.lineTo(lastPt.x, lastPt.y);
      } else {
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
      }
      ctx.stroke();
    }
  } else if (d.kind === 'fib_retracement' || d.kind === 'fib_extension') {
    const aStart = cfg.fibReverse ? p1.anchor.scaled_price : p0.anchor.scaled_price;
    const aEnd = cfg.fibReverse ? p0.anchor.scaled_price : p1.anchor.scaled_price;
    const extAnchor = d.kind === 'fib_extension' && pts[2] ? pts[2].anchor.scaled_price : null;

    const priceForRatio = (ratio: number): number => {
      if (cfg.fibLogScale && aStart > 0 && aEnd > 0) {
        const l0 = Math.log(aStart);
        const l1 = Math.log(aEnd);
        if (extAnchor !== null && extAnchor > 0) {
          return Math.exp(Math.log(extAnchor) + (l1 - l0) * ratio);
        }
        return Math.exp(l0 + (l1 - l0) * ratio);
      }
      if (extAnchor !== null) return extAnchor + (aEnd - aStart) * ratio;
      return aStart + (aEnd - aStart) * ratio;
    };

    if (cfg.fibShowTrendline) {
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(1, cfg.width * 0.85);
      ctx.setLineDash(lineDashForStyle(cfg.fibTrendlineStyle, cfg.width));
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      if (d.kind === 'fib_extension' && pts[2]) ctx.lineTo(pts[2].x, pts[2].y);
      ctx.stroke();
    }

    const left = cfg.extendLeft ? plot.x : Math.min(p0.x, p1.x);
    const right = cfg.extendRight ? plot.x + plot.width : Math.max(p0.x, p1.x, left + 130);
    const activeLevels = cfg.fibLevels.filter((l) => l.enabled).sort((a, b) => a.ratio - b.ratio);

    // Optional shaded bands between consecutive active levels
    if (cfg.fibShowBackground && activeLevels.length >= 2) {
      for (let i = 0; i < activeLevels.length - 1; i++) {
        const lvA = activeLevels[i]!;
        const lvB = activeLevels[i + 1]!;
        const yA = priceToY(priceForRatio(lvA.ratio), bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
        const yB = priceToY(priceForRatio(lvB.ratio), bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
        ctx.fillStyle = hexToRgba(lvB.color, Math.min(20, Math.max(6, cfg.fillOpacity)));
        ctx.fillRect(left, Math.min(yA, yB), right - left, Math.abs(yB - yA));
      }
    }

    ctx.lineWidth = cfg.fibLevelWidth;
    ctx.setLineDash(lineDashForStyle(cfg.fibLevelStyle, cfg.fibLevelWidth));
    for (const lv of activeLevels) {
      const price = priceForRatio(lv.ratio);
      const y = snapCrispLine(priceToY(price, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted)), dpr);
      ctx.strokeStyle = lv.color;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();

      const parts: string[] = [];
      if (cfg.fibShowLevels) parts.push(lv.ratio.toFixed(3));
      if (cfg.fibShowPrices) parts.push(`(${formatScaledPrice(Math.round(price), priceScale)})`);
      if (parts.length > 0) {
        ctx.fillStyle = lv.color;
        ctx.font = `${cfg.fibFontSize}px ui-monospace, monospace`;
        ctx.textAlign = 'left';
        ctx.fillText(parts.join(' '), left + 5, y - 3);
      }
    }
    ctx.setLineDash([]);
  } else if (d.kind === 'pitchfork') {
    const p2 = pts[2];
    if (p2) {
      let midAnchorX = p0.x;
      let midAnchorY = p0.y;
      const midBCX = (p1.x + p2.x) / 2;
      const midBCY = (p1.y + p2.y) / 2;

      if (cfg.pitchforkVariant === 'schiff') {
        midAnchorY = (p0.y + p1.y) / 2;
      } else if (cfg.pitchforkVariant === 'modified_schiff') {
        midAnchorX = (p0.x + p1.x) / 2;
        midAnchorY = (p0.y + p1.y) / 2;
      } else if (cfg.pitchforkVariant === 'inside') {
        midAnchorX = (p0.x + midBCX) / 2;
        midAnchorY = (p0.y + midBCY) / 2;
      }

      const dx = midBCX - midAnchorX;
      const dy = midBCY - midAnchorY;
      const len = Math.hypot(dx, dy) || 1;
      const extMult = Math.max(plot.width, plot.height) / len;
      const ex = midAnchorX + dx * extMult;
      const ey = midAnchorY + dy * extMult;

      // Outer prongs parallel to median line through p1 and p2
      const halfSpanX = p1.x - midBCX;
      const halfSpanY = p1.y - midBCY;

      if (cfg.fillEnabled && cfg.fillOpacity > 0) {
        ctx.fillStyle = hexToRgba(cfg.fillColor, cfg.fillOpacity);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p1.x + dx * extMult, p1.y + dy * extMult);
        ctx.lineTo(p2.x + dx * extMult, p2.y + dy * extMult);
        ctx.lineTo(p2.x, p2.y);
        ctx.closePath();
        ctx.fill();
      }

      // Median line
      ctx.beginPath();
      ctx.moveTo(midAnchorX, midAnchorY);
      ctx.lineTo(ex, ey);
      // Prong B & C
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p1.x + dx * extMult, p1.y + dy * extMult);
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(p2.x + dx * extMult, p2.y + dy * extMult);
      ctx.stroke();

      // Optional 0.5 / 1.5 standard deviation channels
      if (cfg.pitchforkShowStdLevels) {
        ctx.setLineDash([3, 3]);
        for (const mult of [-1.5, -0.5, 0.5, 1.5]) {
          const sx = midBCX + halfSpanX * mult;
          const sy = midBCY + halfSpanY * mult;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + dx * extMult, sy + dy * extMult);
          ctx.stroke();
        }
      }
      ctx.setLineDash([]);
    } else {
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
  } else if (d.kind === 'long_position' || d.kind === 'short_position') {
    const p2 = pts[2] ?? p1;
    const w = Math.max(85, Math.abs(p1.x - p0.x));
    const entryY = p0.y;
    const targetY = p1.y;
    const stopY = p2.y;
    ctx.setLineDash([]);
    ctx.fillStyle = hexToRgba('#26a69a', Math.max(10, cfg.fillOpacity));
    ctx.fillRect(p0.x, Math.min(entryY, targetY), w, Math.abs(targetY - entryY));
    ctx.fillStyle = hexToRgba('#ef5350', Math.max(10, cfg.fillOpacity));
    ctx.fillRect(p0.x, Math.min(entryY, stopY), w, Math.abs(stopY - entryY));
    ctx.strokeStyle = strokeColor;
    ctx.beginPath();
    ctx.moveTo(p0.x, entryY);
    ctx.lineTo(p0.x + w, entryY);
    ctx.stroke();
    if (pts.length >= 3) {
      const pm = computePositionMetrics(
        p0.anchor.scaled_price,
        p1.anchor.scaled_price,
        p2.anchor.scaled_price,
        priceScale,
        cfg.position,
      );
      const chunks: string[] = [d.kind === 'long_position' ? 'LONG' : 'SHORT'];
      if (cfg.position.showRR) chunks.push(`R:R ${pm.rr !== null ? pm.rr.toFixed(2) : 'N/A'}`);
      if (cfg.position.showQty) chunks.push(`Qty ${pm.qty.toFixed(cfg.position.qtyPrecision)}`);
      if (cfg.position.showPnl) chunks.push(`+$${pm.rewardAmount.toFixed(0)} / -$${pm.riskAmount.toFixed(0)}`);
      ctx.fillStyle = pal.drawingTextFallback;
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(chunks.join('  ·  '), p0.x + 6, entryY - 5);
    }
  } else if (d.kind === 'text_callout') {
    ctx.setLineDash([]);
    const text = cfg.text.text || d.label || 'Note';
    if (cfg.text.pointerStyle === 'dot') {
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (cfg.text.pointerStyle === 'arrow') {
      ctx.strokeStyle = strokeColor;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p0.x + 12, p0.y - 12);
      ctx.stroke();
    }
    drawStyledTextLabel(ctx, p0.x + (cfg.text.pointerStyle === 'arrow' ? 14 : 6), p0.y - 4, text, cfg, pal);
  } else if (d.kind === 'anchored_vwap') {
    const startIdx = Math.round(timeToBarIndex(candles, p0.anchor.utc_ts));
    const av = computeAnchoredVwap(candles, startIdx);
    if (!av.available) {
      ctx.fillStyle = pal.axisText;
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(av.reason ?? 'AVWAP N/A (no volume)', p0.x + 6, p0.y - 6);
    } else {
      const drawBand = (vals: readonly number[], color: string, width: number, dash: number[]) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.setLineDash(dash);
        ctx.beginPath();
        av.points.forEach((pt, i) => {
          const bx = barIndexToX(pt.idx, rightBarFloat, plot, vp);
          const by = priceToY(vals[i]!, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
          if (i === 0) ctx.moveTo(bx, by);
          else ctx.lineTo(bx, by);
        });
        ctx.stroke();
      };
      drawBand(av.points.map((x) => x.vwap), strokeColor, Math.max(1.5, cfg.width), []);
      drawBand(av.points.map((x) => x.upper1), hexToRgba(strokeColor, 0.55), 1, [4, 3]);
      drawBand(av.points.map((x) => x.lower1), hexToRgba(strokeColor, 0.55), 1, [4, 3]);
      drawBand(av.points.map((x) => x.upper2), hexToRgba(strokeColor, 0.35), 1, [2, 3]);
      drawBand(av.points.map((x) => x.lower2), hexToRgba(strokeColor, 0.35), 1, [2, 3]);
      ctx.setLineDash([]);
      ctx.fillStyle = strokeColor;
      ctx.font = 'bold 9.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('AVWAP', p0.x + 4, p0.y - 6);
    }
  } else if (d.kind === 'fixed_volume_profile') {
    const i0 = Math.round(timeToBarIndex(candles, p0.anchor.utc_ts));
    const i1 = Math.round(timeToBarIndex(candles, p1.anchor.utc_ts));
    const leftX = Math.min(p0.x, p1.x);
    const boxW = Math.max(20, Math.abs(p1.x - p0.x));
    const topY = Math.min(p0.y, p1.y);
    const boxH = Math.max(16, Math.abs(p1.y - p0.y));
    ctx.strokeStyle = hexToRgba(strokeColor, 0.55);
    ctx.strokeRect(leftX, topY, boxW, boxH);
    const vpProf = computeFixedRangeVolumeProfile(candles, i0, i1, 20);
    if (!vpProf.available) {
      ctx.fillStyle = pal.axisText;
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('FRVP N/A (no reported volume)', leftX + boxW / 2, topY + boxH / 2);
    } else {
      for (const b of vpProf.bins) {
        if (b.vol <= 0) continue;
        const yHi = priceToY(b.priceHigh, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
        const yLo = priceToY(b.priceLow, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
        const barH = Math.max(1.5, Math.abs(yLo - yHi) - 0.5);
        const bw = (b.vol / vpProf.maxVol) * boxW * 0.85;
        ctx.fillStyle = b.bullVol >= b.bearVol ? 'rgba(8,153,129,0.42)' : 'rgba(242,54,69,0.42)';
        ctx.fillRect(leftX, Math.min(yHi, yLo), bw, barH);
      }
      const pocY = priceToY(vpProf.pocPrice, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(leftX, pocY);
      ctx.lineTo(leftX + boxW, pocY);
      ctx.stroke();
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 9.5px ui-monospace, monospace';
      ctx.textAlign = 'left';
      ctx.fillText('POC', leftX + 4, pocY - 4);
    }
  } else if (d.kind === 'gann_fan') {
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const ratios = [0.25, 0.5, 1, 2, 4];
    for (const r of ratios) {
      const tx = p0.x + (Math.abs(dx) < 1 ? 80 : dx) * (plot.width / Math.max(1, Math.abs(dx)));
      const ty = p0.y + dy * r * (plot.width / Math.max(1, Math.abs(dx)));
      ctx.strokeStyle = r === 1 ? strokeColor : hexToRgba(strokeColor, 0.5);
      ctx.lineWidth = r === 1 ? Math.max(1.5, cfg.width) : 1;
      ctx.setLineDash(r === 1 ? [] : [4, 3]);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillStyle = strokeColor;
    ctx.font = 'bold 9px ui-monospace, monospace';
    ctx.fillText('1×1', p1.x + 4, p1.y - 4);
  } else if (d.kind === 'bars_pattern') {
    const i0 = Math.max(0, Math.min(candles.length - 1, Math.round(timeToBarIndex(candles, p0.anchor.utc_ts))));
    const i1 = Math.max(0, Math.min(candles.length - 1, Math.round(timeToBarIndex(candles, p1.anchor.utc_ts))));
    const lo = Math.min(i0, i1);
    const hi = Math.max(i0, i1);
    if (hi > lo) {
      const baseClose = candles[lo]!.close;
      const targetAnchor = pts[2] ? pts[2].anchor : p1.anchor;
      const dstIdx = Math.round(timeToBarIndex(candles, targetAnchor.utc_ts));
      const pOffset = targetAnchor.scaled_price - baseClose;
      ctx.strokeStyle = hexToRgba(strokeColor, 0.85);
      ctx.setLineDash([4, 2]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = lo; i <= hi; i++) {
        const cx = barIndexToX(dstIdx + (i - lo), rightBarFloat, plot, vp);
        const cy = priceToY(candles[i]!.close + pOffset, bounds, plot, vp.priceScaleMode, Boolean(vp.inverted));
        if (i === lo) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = strokeColor;
      ctx.font = 'bold 9px ui-monospace, monospace';
      ctx.fillText('GHOST PATTERN', (pts[2]?.x ?? p1.x) + 4, (pts[2]?.y ?? p1.y) - 6);
    }
  } else {
    // trendline, ray, extended_line, parallel_channel, price_date_measure
    let sx = p0.x;
    let sy = p0.y;
    let ex = p1.x;
    let ey = p1.y;
    const extL = cfg.extendLeft || d.kind === 'extended_line';
    const extR = cfg.extendRight || d.kind === 'ray' || d.kind === 'extended_line';
    if (d.kind !== 'price_date_measure' && Math.abs(p1.x - p0.x) > 0.1) {
      const slope = (p1.y - p0.y) / (p1.x - p0.x);
      if (extL) {
        sx = 0;
        sy = p0.y + slope * (0 - p0.x);
      }
      if (extR) {
        ex = plot.width;
        ey = p0.y + slope * (ex - p0.x);
      }
    }
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    if (d.kind === 'parallel_channel' && pts[2]) {
      const dy = pts[2].y - p0.y;
      ctx.beginPath();
      ctx.moveTo(sx, sy + dy);
      ctx.lineTo(ex, ey + dy);
      ctx.stroke();
      if (cfg.showMidline) {
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(sx, sy + dy / 2);
        ctx.lineTo(ex, ey + dy / 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      if (cfg.fillEnabled && cfg.fillOpacity > 0) {
        ctx.fillStyle = hexToRgba(cfg.fillColor, cfg.fillOpacity);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.lineTo(ex, ey + dy);
        ctx.lineTo(sx, sy + dy);
        ctx.closePath();
        ctx.fill();
      }
    }
    if (d.kind === 'price_date_measure') {
      const diff = p1.anchor.scaled_price - p0.anchor.scaled_price;
      const pct = p0.anchor.scaled_price !== 0 ? (diff / Math.abs(p0.anchor.scaled_price)) * 100 : 0;
      const bars = Math.abs(Math.round(timeToBarIndex(candles, p1.anchor.utc_ts) - timeToBarIndex(candles, p0.anchor.utc_ts)));
      ctx.setLineDash([]);
      ctx.fillStyle = diff >= 0 ? 'rgba(38,166,154,0.18)' : 'rgba(239,83,80,0.18)';
      ctx.fillRect(Math.min(p0.x, p1.x), Math.min(p0.y, p1.y), Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y));
      const parts: string[] = [];
      if (cfg.measure.showPriceDelta) parts.push(`${diff >= 0 ? '+' : ''}${formatScaledPrice(Math.round(diff), priceScale)}`);
      if (cfg.measure.showPercent) parts.push(`(${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`);
      if (cfg.measure.showBars) parts.push(`${bars} bars`);
      if (parts.length > 0) {
        ctx.fillStyle = diff >= 0 ? (themeMode === 'light' ? '#0f766e' : '#5eead4') : themeMode === 'light' ? '#b91c1c' : '#fca5a5';
        ctx.font = 'bold 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(parts.join(' · '), (p0.x + p1.x) / 2, Math.min(p0.y, p1.y) - 6);
      }
    } else if (cfg.text.text.trim()) {
      ctx.setLineDash([]);
      const lx = cfg.text.alignH === 'left' ? p0.x : cfg.text.alignH === 'right' ? p1.x : (p0.x + p1.x) / 2;
      const ly = cfg.text.alignH === 'left' ? p0.y : cfg.text.alignH === 'right' ? p1.y : (p0.y + p1.y) / 2;
      drawStyledTextLabel(ctx, lx, ly - 4, cfg.text.text, cfg, pal);
    }
  }

  ctx.setLineDash([]);
  if (selected && !isPreview && d.kind !== 'brush') {
    for (const pt of pts) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function toHeikinAshi(candles: readonly CandleRecord[]): CandleRecord[] {
  const out: CandleRecord[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i]!;
    const haClose = Math.round((c.open + c.high + c.low + c.close) / 4);
    const prev = out[i - 1];
    const haOpen = prev ? Math.round((prev.open + prev.close) / 2) : Math.round((c.open + c.close) / 2);
    out.push({
      ...c,
      open: haOpen,
      close: haClose,
      high: Math.max(c.high, haOpen, haClose),
      low: Math.min(c.low, haOpen, haClose),
    });
  }
  return out;
}
