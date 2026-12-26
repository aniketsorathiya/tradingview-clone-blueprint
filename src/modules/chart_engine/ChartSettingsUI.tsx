import { useState } from 'react';
import type { LineStyleKind, ThemeMode } from '../drawing_tools/drawingSettings';
import {
  BUILTIN_CHART_TEMPLATES,
  defaultChartSettings,
  defaultIndicatorConfig,
  type BackgroundMode,
  type ChartSettings,
  type ChartSettingsTemplateStore,
  type GridMode,
  type IndicatorConfig,
  type PriceSource,
} from './chartSettings';

type ChartSettingsTab = 'symbol' | 'status' | 'scales' | 'canvas' | 'trading' | 'alerts' | 'overlays';

export interface ChartSettingsModalProps {
  settings: ChartSettings;
  theme: ThemeMode;
  templates: ChartSettingsTemplateStore;
  onApplyLive: (next: ChartSettings) => void;
  onCancel: () => void;
  onClose: () => void;
  onSaveTemplate: (name: string, settings: ChartSettings) => void;
  onOpenThemeStudio?: () => void;
}

export function ChartSettingsModal(props: ChartSettingsModalProps) {
  const [tab, setTab] = useState<ChartSettingsTab>('symbol');
  const [tplName, setTplName] = useState('');
  const cs = props.settings;
  const set = (next: ChartSettings) => props.onApplyLive(next);

  const allTemplates = [...BUILTIN_CHART_TEMPLATES, ...props.templates.templates];

  return (
    <div className="ds-backdrop" onClick={props.onCancel}>
      <div className="ds-modal" data-testid="chart-settings-modal" style={{ width: 'min(700px, 96vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="ds-hdr">
          <h3>Chart Settings</h3>
          <button type="button" className="tb-btn" onClick={props.onCancel}>✕</button>
        </div>

        <div className="ds-tabs" role="tablist" style={{ flexWrap: 'nowrap', overflowX: 'auto', whiteSpace: 'nowrap' }}>
          {(
            [
              ['symbol', 'Symbol'],
              ['status', 'Status Line'],
              ['scales', 'Scales & Lines'],
              ['canvas', 'Canvas'],
              ['trading', 'Trading'],
              ['alerts', 'Alerts & Events'],
              ['overlays', 'Overlays & Features'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`ds-tab ${tab === id ? 'active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="ds-body">
          {/* 2.1 SYMBOL TAB */}
          {tab === 'symbol' ? (
            <>
              <div className="ds-row">
                <label>Candle Body (Up / Down)</label>
                <div className="ds-inline">
                  <input type="color" className="draw-color-native" aria-label="Body up color" value={cs.symbol.bodyUp} onChange={(e) => set({ ...cs, symbol: { ...cs.symbol, bodyUp: e.target.value } })} />
                  <input type="color" className="draw-color-native" aria-label="Body down color" value={cs.symbol.bodyDown} onChange={(e) => set({ ...cs, symbol: { ...cs.symbol, bodyDown: e.target.value } })} />
                </div>
              </div>
              <div className="ds-row">
                <label>Candle Border (Up / Down)</label>
                <div className="ds-inline">
                  <input type="color" className="draw-color-native" value={cs.symbol.borderUp} onChange={(e) => set({ ...cs, symbol: { ...cs.symbol, borderUp: e.target.value } })} />
                  <input type="color" className="draw-color-native" value={cs.symbol.borderDown} onChange={(e) => set({ ...cs, symbol: { ...cs.symbol, borderDown: e.target.value } })} />
                </div>
              </div>
              <div className="ds-row">
                <label>Wick (Up / Down)</label>
                <div className="ds-inline">
                  <input type="color" className="draw-color-native" value={cs.symbol.wickUp} onChange={(e) => set({ ...cs, symbol: { ...cs.symbol, wickUp: e.target.value } })} />
                  <input type="color" className="draw-color-native" value={cs.symbol.wickDown} onChange={(e) => set({ ...cs, symbol: { ...cs.symbol, wickDown: e.target.value } })} />
                </div>
              </div>
              <div className="ds-row">
                <label>Candle Opacity</label>
                <div className="ds-inline">
                  <input type="range" min={15} max={100} value={cs.symbol.candleOpacity} onChange={(e) => set({ ...cs, symbol: { ...cs.symbol, candleOpacity: Number(e.target.value) } })} />
                  <span className="mono-sm">{cs.symbol.candleOpacity}%</span>
                </div>
              </div>
              <div className="ds-row">
                <label>Line / Area Style</label>
                <div className="ds-inline">
                  <input type="color" className="draw-color-native" value={cs.symbol.lineColor} onChange={(e) => set({ ...cs, symbol: { ...cs.symbol, lineColor: e.target.value } })} />
                  <span className="muted">Area fill</span>
                  <input type="range" min={0} max={80} value={cs.symbol.areaFillOpacity} onChange={(e) => set({ ...cs, symbol: { ...cs.symbol, areaFillOpacity: Number(e.target.value) } })} />
                  <span className="mono-sm">{cs.symbol.areaFillOpacity}%</span>
                </div>
              </div>
            </>
          ) : null}

          {/* 2.2 STATUS LINE TAB */}
          {tab === 'status' ? (
            <div className="ds-vis-grid">
              <label className="ds-check"><input type="checkbox" checked={cs.statusLine.showSymbolBadge} onChange={(e) => set({ ...cs, statusLine: { ...cs.statusLine, showSymbolBadge: e.target.checked } })} />Symbol / venue badge</label>
              <label className="ds-check"><input type="checkbox" checked={cs.statusLine.showOhlc} onChange={(e) => set({ ...cs, statusLine: { ...cs.statusLine, showOhlc: e.target.checked } })} />OHLC values</label>
              <label className="ds-check"><input type="checkbox" checked={cs.statusLine.showBarChange} onChange={(e) => set({ ...cs, statusLine: { ...cs.statusLine, showBarChange: e.target.checked } })} />Bar change delta / %</label>
              <label className="ds-check"><input type="checkbox" checked={cs.statusLine.showVolume} onChange={(e) => set({ ...cs, statusLine: { ...cs.statusLine, showVolume: e.target.checked } })} />Volume readout</label>
              <label className="ds-check"><input type="checkbox" checked={cs.statusLine.showPartialPill} onChange={(e) => set({ ...cs, statusLine: { ...cs.statusLine, showPartialPill: e.target.checked } })} />PARTIAL bar pill</label>
            </div>
          ) : null}

          {/* 2.3 SCALES & LINES TAB */}
          {tab === 'scales' ? (
            <>
              <div className="ds-vis-grid">
                <label className="ds-check"><input type="checkbox" checked={cs.scales.showLastPriceLine} onChange={(e) => set({ ...cs, scales: { ...cs.scales, showLastPriceLine: e.target.checked } })} />Last price line</label>
                <label className="ds-check"><input type="checkbox" checked={cs.scales.showLastPriceLabel} onChange={(e) => set({ ...cs, scales: { ...cs.scales, showLastPriceLabel: e.target.checked } })} />Last price axis label</label>
                <label className="ds-check"><input type="checkbox" checked={cs.scales.showHighLowLines} onChange={(e) => set({ ...cs, scales: { ...cs.scales, showHighLowLines: e.target.checked } })} />Visible High / Low lines</label>
                <label className="ds-check"><input type="checkbox" checked={cs.scales.showPrevCloseLine} onChange={(e) => set({ ...cs, scales: { ...cs.scales, showPrevCloseLine: e.target.checked } })} />Previous close line</label>
                <label className="ds-check"><input type="checkbox" checked={cs.scales.showCountdown} onChange={(e) => set({ ...cs, scales: { ...cs.scales, showCountdown: e.target.checked } })} />Countdown to bar close</label>
                <label className="ds-check"><input type="checkbox" checked={cs.scales.showWatermark} onChange={(e) => set({ ...cs, scales: { ...cs.scales, showWatermark: e.target.checked } })} />Symbol Watermark</label>
              </div>
              <div className="ds-row">
                <label>Watermark Opacity</label>
                <div className="ds-inline">
                  <input type="range" min={3} max={40} value={cs.scales.watermarkOpacity} onChange={(e) => set({ ...cs, scales: { ...cs.scales, watermarkOpacity: Number(e.target.value) } })} />
                  <span className="mono-sm">{cs.scales.watermarkOpacity}%</span>
                </div>
              </div>
              <div className="ds-row">
                <label>Top / Bottom Margin</label>
                <div className="ds-inline">
                  <span className="muted">Top</span>
                  <input type="number" min={0} max={35} className="ds-input" style={{ width: 60 }} value={cs.scales.topMarginPct} onChange={(e) => set({ ...cs, scales: { ...cs.scales, topMarginPct: Math.max(0, Math.min(35, Number(e.target.value) || 0)) } })} />
                  <span className="muted">%  Bottom</span>
                  <input type="number" min={0} max={35} className="ds-input" style={{ width: 60 }} value={cs.scales.bottomMarginPct} onChange={(e) => set({ ...cs, scales: { ...cs.scales, bottomMarginPct: Math.max(0, Math.min(35, Number(e.target.value) || 0)) } })} />
                  <span className="muted">%</span>
                </div>
              </div>
            </>
          ) : null}

          {/* 2.4 CANVAS TAB */}
          {tab === 'canvas' ? (
            <>
              <div className="ds-row">
                <label>Background</label>
                <div className="ds-inline">
                  <select className="ds-select" value={cs.canvas.bgMode} onChange={(e) => set({ ...cs, canvas: { ...cs.canvas, bgMode: e.target.value as BackgroundMode } })}>
                    <option value="solid">Solid</option>
                    <option value="gradient">Gradient</option>
                  </select>
                  <input type="color" className="draw-color-native" aria-label="Background color 1" value={cs.canvas.bgColor1} onChange={(e) => set({ ...cs, canvas: { ...cs.canvas, bgColor1: e.target.value } })} />
                  {cs.canvas.bgMode === 'gradient' ? (
                    <input type="color" className="draw-color-native" aria-label="Background color 2" value={cs.canvas.bgColor2} onChange={(e) => set({ ...cs, canvas: { ...cs.canvas, bgColor2: e.target.value } })} />
                  ) : null}
                </div>
              </div>
              <div className="ds-row">
                <label>Grid Lines</label>
                <div className="ds-inline">
                  <select className="ds-select" aria-label="Grid mode" value={cs.canvas.gridMode} onChange={(e) => set({ ...cs, canvas: { ...cs.canvas, gridMode: e.target.value as GridMode } })}>
                    <option value="both">Vertical &amp; Horizontal</option>
                    <option value="vert">Vertical only</option>
                    <option value="horz">Horizontal only</option>
                    <option value="none">None</option>
                  </select>
                  <input type="color" className="draw-color-native" value={cs.canvas.gridColor} onChange={(e) => set({ ...cs, canvas: { ...cs.canvas, gridColor: e.target.value } })} />
                </div>
              </div>
              <div className="ds-row">
                <label>Crosshair</label>
                <div className="ds-inline">
                  <input type="color" className="draw-color-native" value={cs.canvas.crosshairColor} onChange={(e) => set({ ...cs, canvas: { ...cs.canvas, crosshairColor: e.target.value } })} />
                  <select className="ds-select" value={cs.canvas.crosshairStyle} onChange={(e) => set({ ...cs, canvas: { ...cs.canvas, crosshairStyle: e.target.value as LineStyleKind } })}>
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                </div>
              </div>
              <div className="ds-row">
                <label>Axis Border Color</label>
                <input type="color" className="draw-color-native" value={cs.canvas.axisBorderColor} onChange={(e) => set({ ...cs, canvas: { ...cs.canvas, axisBorderColor: e.target.value } })} />
              </div>
              {props.onOpenThemeStudio ? (
                <div className="ds-row">
                  <label>Theme Presets</label>
                  <button
                    type="button"
                    className="tb-btn tb-primary"
                    onClick={() => {
                      props.onClose();
                      props.onOpenThemeStudio?.();
                    }}
                  >
                    Open Theme Studio (15 Editable Themes)…
                  </button>
                </div>
              ) : null}
            </>
          ) : null}

          {/* 2.5 TRADING TAB */}
          {tab === 'trading' ? (
            <div className="ds-vis-grid">
              <label className="ds-check"><input type="checkbox" checked={cs.trading.showReplayTradeControls} onChange={(e) => set({ ...cs, trading: { ...cs.trading, showReplayTradeControls: e.target.checked } })} />Replay Buy / Sell / Flat buttons</label>
              <label className="ds-check"><input type="checkbox" checked={cs.trading.showPositionMarkers} onChange={(e) => set({ ...cs, trading: { ...cs.trading, showPositionMarkers: e.target.checked } })} />Open position &amp; uPnL readout</label>
              <label className="ds-check"><input type="checkbox" checked={cs.trading.showExecutionLabels} onChange={(e) => set({ ...cs, trading: { ...cs.trading, showExecutionLabels: e.target.checked } })} />Execution notes on ledger</label>
            </div>
          ) : null}

          {/* 2.6 ALERTS & EVENTS TAB */}
          {tab === 'alerts' ? (
            <div className="ds-vis-grid">
              <label className="ds-check"><input type="checkbox" checked={cs.alertsEvents.showAlertLines} onChange={(e) => set({ ...cs, alertsEvents: { ...cs.alertsEvents, showAlertLines: e.target.checked } })} />Alert lines &amp; markers on chart</label>
              <label className="ds-check"><input type="checkbox" checked={cs.alertsEvents.showGapBands} onChange={(e) => set({ ...cs, alertsEvents: { ...cs.alertsEvents, showGapBands: e.target.checked } })} />Data Gap warning bands</label>
              <label className="ds-check"><input type="checkbox" checked={cs.alertsEvents.showRepaintBadge} onChange={(e) => set({ ...cs, alertsEvents: { ...cs.alertsEvents, showRepaintBadge: e.target.checked } })} />REPAINT RISK warning badge</label>
              <label className="ds-check"><input type="checkbox" checked={cs.alertsEvents.soundAlertsEnabled} onChange={(e) => set({ ...cs, alertsEvents: { ...cs.alertsEvents, soundAlertsEnabled: e.target.checked } })} />Audio chime on alert trigger</label>
              <label className="ds-check"><input type="checkbox" checked={cs.alertsEvents.desktopNotificationsEnabled} onChange={(e) => set({ ...cs, alertsEvents: { ...cs.alertsEvents, desktopNotificationsEnabled: e.target.checked } })} />Browser desktop notifications</label>
            </div>
          ) : null}

          {/* 2.7 OVERLAYS & FEATURES TAB */}
          {tab === 'overlays' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="mono-dim" style={{ fontWeight: 700, fontSize: 10, textTransform: 'uppercase' }}>Sessions, Killzones &amp; Key Levels</div>
              <div className="ds-vis-grid">
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showSessions} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showSessions: e.target.checked } })} />Asian / London / NY Sessions</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showKillzones} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showKillzones: e.target.checked } })} />Killzones (LDN / NY Open)</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showPdhPdl} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showPdhPdl: e.target.checked } })} />Prev Day H/L (PDH / PDL)</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showPwhPwl} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showPwhPwl: e.target.checked } })} />Prev Week H/L (PWH / PWL)</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showOrb} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showOrb: e.target.checked } })} />Opening Range (ORB)</label>
                <label className="ds-inline" style={{ fontSize: 11 }}>
                  ORB mins:
                  <select className="ds-select" value={cs.overlays.orbMinutes} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, orbMinutes: Number(e.target.value) } })}>
                    <option value={15}>15m</option>
                    <option value={30}>30m</option>
                    <option value={60}>60m</option>
                  </select>
                </label>
              </div>

              <div className="mono-dim" style={{ fontWeight: 700, fontSize: 10, textTransform: 'uppercase' }}>Volume Profile &amp; Smart Money Structure (Non-Repainting)</div>
              <div className="ds-vis-grid">
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showVolumeProfile} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showVolumeProfile: e.target.checked } })} />Visible Range Volume Profile (POC/VAH/VAL)</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showSmcSwings} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showSmcSwings: e.target.checked } })} />Confirmed Swing H/L</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showSmcBosChoch} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showSmcBosChoch: e.target.checked } })} />BOS / CHoCH Breaks</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showSmcFvg} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showSmcFvg: e.target.checked } })} />Fair Value Gaps (FVG)</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showSmcOrderBlocks} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showSmcOrderBlocks: e.target.checked } })} />Order Blocks (OB)</label>
              </div>

              <div className="mono-dim" style={{ fontWeight: 700, fontSize: 10, textTransform: 'uppercase' }}>CryptoHFTData Order Flow &amp; Derivatives</div>
              <div className="ds-vis-grid">
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showCvdPane} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showCvdPane: e.target.checked } })} />CVD / Volume Delta sub-pane</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showFootprintClusters} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showFootprintClusters: e.target.checked } })} />Footprint Delta badges</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showDerivativesPane} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showDerivativesPane: e.target.checked } })} />Funding / Open Interest pane</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showLiquidations} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showLiquidations: e.target.checked } })} />Liquidation markers</label>
              </div>

              <div className="mono-dim" style={{ fontWeight: 700, fontSize: 10, textTransform: 'uppercase' }}>News Events &amp; Replay Automation</div>
              <div className="ds-vis-grid">
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showNewsMarkers} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showNewsMarkers: e.target.checked } })} />Economic News event flags</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.pauseReplayBeforeNews} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, pauseReplayBeforeNews: e.target.checked } })} />Auto-pause Replay before HIGH news</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showReplayTradeMarkers} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showReplayTradeMarkers: e.target.checked } })} />Replay execution arrows (▲/▼/✕)</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.autoSnapshotOnExit} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, autoSnapshotOnExit: e.target.checked } })} />Auto-snapshot PNG on trade exit</label>
              </div>

              <div className="mono-dim" style={{ fontWeight: 700, fontSize: 10, textTransform: 'uppercase' }}>Risk Auto-Sizing &amp; Renko</div>
              <div className="ds-vis-grid" style={{ alignItems: 'center' }}>
                <label className="ds-inline" style={{ fontSize: 11 }}>Account ($): <input type="number" className="ds-input" style={{ width: 78 }} min={10} value={cs.overlays.accountBalance} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, accountBalance: Math.max(10, Number(e.target.value) || 10000) } })} /></label>
                <label className="ds-inline" style={{ fontSize: 11 }}>Risk %: <input type="number" className="ds-input" style={{ width: 58 }} step="0.25" min={0.1} max={100} value={cs.overlays.riskPercent} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, riskPercent: Math.max(0.1, Number(e.target.value) || 1) } })} /></label>
                <label className="ds-inline" style={{ fontSize: 11 }}>Leverage: <input type="number" className="ds-input" style={{ width: 52 }} min={1} max={500} value={cs.overlays.defaultLeverage} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, defaultLeverage: Math.max(1, Number(e.target.value) || 1) } })} /></label>
                <label className="ds-inline" style={{ fontSize: 11 }}>News pause (m): <input type="number" className="ds-input" style={{ width: 52 }} min={1} max={120} value={cs.overlays.pauseMinutesBeforeNews} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, pauseMinutesBeforeNews: Math.max(1, Number(e.target.value) || 5) } })} /></label>
                <label className="ds-inline" style={{ fontSize: 11 }}>Renko brick (0=auto): <input type="number" className="ds-input" style={{ width: 64 }} min={0} step="any" value={cs.overlays.renkoBrickSize} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, renkoBrickSize: Math.max(0, Number(e.target.value) || 0) } })} /></label>
                <label className="ds-inline" style={{ fontSize: 11 }}>Magnet:
                  <select className="ds-select" value={cs.overlays.magnetStrength} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, magnetStrength: e.target.value === 'weak' ? 'weak' : 'strong' } })}>
                    <option value="strong">Strong (OHLC)</option>
                    <option value="weak">Weak (nearby)</option>
                  </select>
                </label>
              </div>

              <div className="mono-dim" style={{ fontWeight: 700, fontSize: 10, textTransform: 'uppercase' }}>Live, Analysis, Practice &amp; Delivery</div>
              <div className="ds-vis-grid">
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.liveStreamingEnabled} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, liveStreamingEnabled: e.target.checked } })} />Live WebSocket streaming (Binance)</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showMtfMatrix} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showMtfMatrix: e.target.checked } })} />MTF Trend Matrix widget</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showComparisonOverlay} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showComparisonOverlay: e.target.checked } })} />Dual-Symbol comparison (% overlay)</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showCorrelationPane} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showCorrelationPane: e.target.checked } })} />Rolling Pearson Correlation pane</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showPropSimulator} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showPropSimulator: e.target.checked } })} />Prop-Firm Challenge simulator (Replay)</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.blindReplayMode} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, blindReplayMode: e.target.checked } })} />Blind Replay practice (hide symbol/date)</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.showMobileQuickBar} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, showMobileQuickBar: e.target.checked } })} />Mobile Quick-Draw floating bar</label>
                <label className="ds-check"><input type="checkbox" checked={cs.overlays.webhookAlertsEnabled} onChange={(e) => set({ ...cs, overlays: { ...cs.overlays, webhookAlertsEnabled: e.target.checked } })} />Telegram / Discord webhook alerts</label>
              </div>
            </div>
          ) : null}
        </div>

        <div className="ds-ftr" style={{ flexWrap: 'wrap' }}>
          <div className="ds-inline">
            <select
              className="ds-select"
              aria-label="Apply chart template"
              defaultValue=""
              onChange={(e) => {
                const picked = allTemplates.find((t) => t.id === e.target.value);
                if (picked) set(picked.settings);
                e.target.value = '';
              }}
            >
              <option value="">Templates...</option>
              {allTemplates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
            <input
              className="ds-input"
              style={{ width: 120 }}
              placeholder="Save template..."
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
            />
            <button
              type="button"
              className="tb-btn"
              disabled={!tplName.trim()}
              onClick={() => {
                props.onSaveTemplate(tplName.trim(), cs);
                setTplName('');
              }}
            >
              Save
            </button>
            <button type="button" className="tb-btn" onClick={() => set(defaultChartSettings(props.theme))}>
              Reset
            </button>
          </div>
          <div className="ds-inline">
            <button type="button" className="tb-btn" onClick={props.onCancel}>Cancel</button>
            <button type="button" className="tb-btn tb-primary" onClick={props.onClose}>OK</button>
          </div>
        </div>
      </div>
    </div>
  );
}

type IndTab = 'inputs' | 'style' | 'visibility';

export interface IndicatorSettingsModalProps {
  name: string;
  config: IndicatorConfig;
  onApply: (next: IndicatorConfig) => void;
  onClose: () => void;
}

export function IndicatorSettingsModal(props: IndicatorSettingsModalProps) {
  const { name } = props;
  const [tab, setTab] = useState<IndTab>('inputs');
  const [cfg, setCfg] = useState<IndicatorConfig>(() => ({
    ...props.config,
    visibility: { ...props.config.visibility },
  }));

  const update = (next: IndicatorConfig) => {
    setCfg(next);
    props.onApply(next);
  };

  return (
    <div className="ds-backdrop" onClick={props.onClose}>
      <div className="ds-modal" data-testid="indicator-settings-modal" style={{ width: 'min(440px, 94vw)' }} onClick={(e) => e.stopPropagation()}>
        <div className="ds-hdr">
          <h3>{name} Settings</h3>
          <button type="button" className="tb-btn" onClick={props.onClose}>✕</button>
        </div>
        <div className="ds-tabs" role="tablist">
          {(['inputs', 'style', 'visibility'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`ds-tab ${tab === t ? 'active' : ''}`}
              onClick={() => setTab(t)}
            >
              {t[0]!.toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
        <div className="ds-body">
          {tab === 'inputs' ? (
            <>
              <div className="ds-row">
                <label>Length / Period</label>
                <input type="number" min={1} max={500} className="ds-input" style={{ width: 90 }} value={cfg.length} onChange={(e) => update({ ...cfg, length: Math.max(1, Number(e.target.value) || 1) })} />
              </div>
              {name === 'MACD' || name === 'Stochastic' ? (
                <div className="ds-row">
                  <label>Slow / Smooth Length</label>
                  <input type="number" min={1} max={500} className="ds-input" style={{ width: 90 }} value={cfg.length2} onChange={(e) => update({ ...cfg, length2: Math.max(1, Number(e.target.value) || 1) })} />
                </div>
              ) : null}
              {name === 'Bollinger Bands' || name === 'Supertrend' || name === 'MACD' ? (
                <div className="ds-row">
                  <label>{name === 'MACD' ? 'Signal Length' : 'Multiplier / StdDev'}</label>
                  <input type="number" step="0.1" min={0.1} max={50} className="ds-input" style={{ width: 90 }} value={cfg.multiplier} onChange={(e) => update({ ...cfg, multiplier: Math.max(0.1, Number(e.target.value) || 0.1) })} />
                </div>
              ) : null}
              <div className="ds-row">
                <label>Source</label>
                <select className="ds-select" value={cfg.source} onChange={(e) => update({ ...cfg, source: e.target.value as PriceSource })}>
                  <option value="close">Close</option>
                  <option value="open">Open</option>
                  <option value="high">High</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </>
          ) : null}
          {tab === 'style' ? (
            <>
              <div className="ds-row">
                <label>Plot Visible</label>
                <label className="ds-check"><input type="checkbox" checked={cfg.visible} onChange={(e) => update({ ...cfg, visible: e.target.checked })} />Show plot on chart</label>
              </div>
              <div className="ds-row">
                <label>Color &amp; Width</label>
                <div className="ds-inline">
                  <input type="color" className="draw-color-native" value={cfg.color} onChange={(e) => update({ ...cfg, color: e.target.value })} />
                  <select className="ds-select" value={cfg.width} onChange={(e) => update({ ...cfg, width: Number(e.target.value) })}>
                    {[1, 1.5, 2, 3, 4].map((w) => <option key={w} value={w}>{w}px</option>)}
                  </select>
                </div>
              </div>
            </>
          ) : null}
          {tab === 'visibility' ? (
            <div className="ds-vis-grid">
              <label className="ds-check"><input type="checkbox" checked={cfg.visibility.minutes} onChange={(e) => update({ ...cfg, visibility: { ...cfg.visibility, minutes: e.target.checked } })} />Minutes (1m, 5m, 15m)</label>
              <label className="ds-check"><input type="checkbox" checked={cfg.visibility.hours} onChange={(e) => update({ ...cfg, visibility: { ...cfg.visibility, hours: e.target.checked } })} />Hours (1h, 4h)</label>
              <label className="ds-check"><input type="checkbox" checked={cfg.visibility.days} onChange={(e) => update({ ...cfg, visibility: { ...cfg.visibility, days: e.target.checked } })} />Days (1d)</label>
            </div>
          ) : null}
        </div>
        <div className="ds-ftr">
          <button type="button" className="tb-btn" onClick={() => update(defaultIndicatorConfig(name))}>Reset</button>
          <button type="button" className="tb-btn tb-primary" onClick={props.onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
