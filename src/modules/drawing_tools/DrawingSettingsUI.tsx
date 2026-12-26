import { useMemo, useState } from 'react';
import type { CoordinateAnchor, DrawingObject } from '../../contracts';
import {
  AlertClockIcon,
  CloneIcon,
  EyeOffIcon,
  EyeOpenIcon,
  LockClosedIcon,
  LockOpenIcon,
  SettingsGearIcon,
  TrashIcon,
} from '../../components/TvIcons';
import {
  DRAWING_COLOR_SWATCHES,
  computePositionMetrics,
  defaultStyleForKind,
  kindDisplayName,
  parseDrawingStyle,
  supportsDrawingAlert,
  type DrawingStyleConfig,
  type DrawingTemplate,
  type DrawingTemplateStore,
  type LineStyleKind,
  type PitchforkVariant,
  type PointerStyle,
  type TextAlignH,
  type TextAlignV,
  type ThemeMode,
} from './drawingSettings';

export interface FloatingDrawingToolbarProps {
  drawing: DrawingObject;
  theme: ThemeMode;
  templates: DrawingTemplateStore;
  onUpdateStyle: (next: DrawingStyleConfig) => void;
  onOpenSettings: () => void;
  onToggleLock: () => void;
  onToggleVisible: () => void;
  onClone?: () => void;
  onDelete: () => void;
  onCreateAlert: () => void;
  onSaveTemplate: (name: string, style: DrawingStyleConfig) => void;
  onSetDefaultTemplate: (style: DrawingStyleConfig) => void;
}

export function FloatingDrawingToolbar(props: FloatingDrawingToolbarProps) {
  const { drawing, theme, templates } = props;
  const style = useMemo(() => parseDrawingStyle(drawing, theme), [drawing, theme]);
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');

  const matchingTemplates = templates.templates.filter((t) => t.kind === drawing.kind);
  const canAlert = supportsDrawingAlert(drawing.kind);

  return (
    <div className="draw-float-bar" data-testid="floating-drawing-toolbar" onMouseDown={(e) => e.stopPropagation()}>
      <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--muted)', paddingRight: 3 }}>
        {kindDisplayName(drawing.kind)}
      </span>
      <div className="draw-float-sep" />

      {/* Color swatches + custom color */}
      <input
        type="color"
        className="draw-color-native"
        title="Custom line color"
        aria-label="Line color"
        value={style.color}
        onChange={(e) => props.onUpdateStyle({ ...style, color: e.target.value })}
      />
      {DRAWING_COLOR_SWATCHES.slice(0, 5).map((hex) => (
        <button
          key={hex}
          type="button"
          className={`draw-swatch ${style.color.toLowerCase() === hex.toLowerCase() ? 'draw-swatch-active' : ''}`}
          style={{ background: hex }}
          title={`Color ${hex}`}
          onClick={() => props.onUpdateStyle({ ...style, color: hex })}
        />
      ))}

      <div className="draw-float-sep" />

      {/* Line Width */}
      <select
        className="tb-select"
        aria-label="Line width"
        title="Line thickness"
        value={style.width}
        onChange={(e) => props.onUpdateStyle({ ...style, width: Number(e.target.value) })}
      >
        {[1, 1.5, 2, 3, 4, 5].map((w) => (
          <option key={w} value={w}>{w}px</option>
        ))}
      </select>

      {/* Line Style */}
      <select
        className="tb-select"
        aria-label="Line style"
        title="Line style"
        value={style.lineStyle}
        onChange={(e) => props.onUpdateStyle({ ...style, lineStyle: e.target.value as LineStyleKind })}
      >
        <option value="solid">Solid —</option>
        <option value="dashed">Dashed --</option>
        <option value="dotted">Dotted ···</option>
      </select>

      {/* Fill Color (for fillable shapes/zones/positions) */}
      {(
        [
          'rectangle',
          'rotated_rectangle',
          'ellipse',
          'circle',
          'parallel_channel',
          'pitchfork',
          'schiff_pitchfork',
          'modified_schiff_pitchfork',
          'inside_pitchfork',
          'fib_retracement',
          'fib_extension',
          'long_position',
          'short_position',
        ] as string[]
      ).includes(drawing.kind) ? (
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10 }} title="Toggle fill & choose fill color">
          <input
            type="checkbox"
            checked={style.fillEnabled}
            aria-label="Toggle fill"
            onChange={(e) => props.onUpdateStyle({ ...style, fillEnabled: e.target.checked })}
          />
          <input
            type="color"
            className="draw-color-native"
            aria-label="Fill color"
            title="Fill color"
            value={style.fillColor}
            onChange={(e) => props.onUpdateStyle({ ...style, fillEnabled: true, fillColor: e.target.value })}
          />
        </label>
      ) : null}

      {/* Extend Line toggle (for line/ray/channel tools) */}
      {(
        [
          'trendline',
          'ray',
          'extended_line',
          'info_line',
          'horizontal_line',
          'horizontal_ray',
          'parallel_channel',
        ] as string[]
      ).includes(drawing.kind) ? (
        <button
          type="button"
          className={`draw-float-btn ${style.extendLeft || style.extendRight ? 'active' : ''}`}
          aria-label="Toggle extend line"
          title="Extend line left / right"
          onClick={() => {
            const next = !(style.extendLeft || style.extendRight);
            props.onUpdateStyle({ ...style, extendLeft: next, extendRight: next });
          }}
        >
          Ext
        </button>
      ) : null}

      <div className="draw-float-sep" />

      {/* Templates dropdown */}
      <div style={{ position: 'relative' }}>
        <button
          type="button"
          className={`draw-float-btn ${tplOpen ? 'active' : ''}`}
          onClick={() => setTplOpen((v) => !v)}
          title="Save / apply style templates"
        >
          Templates ▾
        </button>
        {tplOpen ? (
          <div
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              marginTop: 4,
              minWidth: 210,
              background: 'var(--panel)',
              border: '1px solid var(--border)',
              borderRadius: 6,
              padding: 8,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              boxShadow: '0 10px 24px rgba(0,0,0,0.4)',
              zIndex: 50,
            }}
          >
            <div style={{ display: 'flex', gap: 4 }}>
              <input
                className="ds-input"
                style={{ flex: 1, minWidth: 0 }}
                placeholder="Template name..."
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
              />
              <button
                type="button"
                className="tb-btn tb-primary"
                disabled={!tplName.trim()}
                onClick={() => {
                  props.onSaveTemplate(tplName.trim(), style);
                  setTplName('');
                }}
              >
                Save
              </button>
            </div>
            <button
              type="button"
              className="tb-btn"
              onClick={() => {
                props.onSetDefaultTemplate(style);
                setTplOpen(false);
              }}
            >
              Set as Default for {kindDisplayName(drawing.kind)}
            </button>
            <button
              type="button"
              className="tb-btn"
              onClick={() => {
                props.onUpdateStyle(defaultStyleForKind(drawing.kind, theme));
                setTplOpen(false);
              }}
            >
              Reset Style to Default
            </button>
            {matchingTemplates.length > 0 ? (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 5, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {matchingTemplates.map((t: DrawingTemplate) => (
                  <button
                    key={t.id}
                    type="button"
                    className="tb-btn"
                    style={{ textAlign: 'left' }}
                    onClick={() => {
                      props.onUpdateStyle(t.style);
                      setTplOpen(false);
                    }}
                  >
                    Apply: {t.name}{t.isDefault ? ' ★' : ''}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {canAlert ? (
        <button
          type="button"
          className="draw-float-btn"
          title="Attach price-crossing alert to this drawing"
          onClick={props.onCreateAlert}
        >
          <AlertClockIcon size={14} /> Alert
        </button>
      ) : null}

      <button
        type="button"
        className={`draw-float-btn ${drawing.locked ? 'active' : ''}`}
        title={drawing.locked ? 'Unlock drawing' : 'Lock drawing'}
        onClick={props.onToggleLock}
      >
        {drawing.locked ? <LockClosedIcon size={14} /> : <LockOpenIcon size={14} />}
      </button>
      <button
        type="button"
        className="draw-float-btn"
        title={drawing.visible ? 'Hide drawing' : 'Show drawing'}
        onClick={props.onToggleVisible}
      >
        {drawing.visible ? <EyeOpenIcon size={14} /> : <EyeOffIcon size={14} />}
      </button>
      {props.onClone ? (
        <button
          type="button"
          className="draw-float-btn"
          title="Clone drawing"
          data-testid="drawing-clone-btn"
          onClick={props.onClone}
        >
          <CloneIcon size={14} />
        </button>
      ) : null}
      <button
        type="button"
        className="draw-float-btn"
        title="Drawing Settings (Style, Text, Coordinates, Visibility)"
        data-testid="drawing-settings-gear"
        onClick={props.onOpenSettings}
      >
        <SettingsGearIcon size={14} />
      </button>
      <button
        type="button"
        className="draw-float-btn draw-float-danger"
        title="Delete drawing"
        onClick={props.onDelete}
      >
        <TrashIcon size={14} />
      </button>
    </div>
  );
}

type SettingsTab = 'style' | 'text' | 'coordinates' | 'visibility';

export interface DrawingSettingsModalProps {
  drawing: DrawingObject;
  theme: ThemeMode;
  priceScale: number;
  onApplyLive: (style: DrawingStyleConfig, anchors: CoordinateAnchor[], label: string | null) => void;
  onCancel: () => void;
  onClose: () => void;
  onSetDefaultTemplate: (style: DrawingStyleConfig) => void;
}

function toUtcDatetimeLocal(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16);
}

function fromUtcDatetimeLocal(val: string, fallback: number): number {
  const parsed = Date.parse(`${val}:00Z`);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export function DrawingSettingsModal(props: DrawingSettingsModalProps) {
  const { drawing, theme, priceScale } = props;
  const divisor = 10 ** priceScale;

  const [tab, setTab] = useState<SettingsTab>('style');
  const [style, setStyle] = useState<DrawingStyleConfig>(() => parseDrawingStyle(drawing, theme));
  const [anchors, setAnchors] = useState<CoordinateAnchor[]>(() => drawing.anchors.map((a) => ({ ...a })));
  const [newFibRatio, setNewFibRatio] = useState('');

  const updateStyle = (next: DrawingStyleConfig) => {
    setStyle(next);
    props.onApplyLive(next, anchors, next.text.text.trim() ? next.text.text : drawing.label);
  };

  const updateAnchor = (idx: number, next: CoordinateAnchor) => {
    const arr = anchors.map((a, i) => (i === idx ? next : a));
    setAnchors(arr);
    props.onApplyLive(style, arr, style.text.text.trim() ? style.text.text : drawing.label);
  };

  const k = drawing.kind;
  const isLineLike = k === 'trendline' || k === 'ray' || k === 'extended_line' || k === 'horizontal_line' || k === 'horizontal_ray' || k === 'parallel_channel';
  const isFillable = k === 'rectangle' || k === 'ellipse' || k === 'parallel_channel' || k === 'pitchfork' || k === 'long_position' || k === 'short_position';
  const isFib = k === 'fib_retracement' || k === 'fib_extension';
  const isPos = k === 'long_position' || k === 'short_position';
  const isMeasure = k === 'price_date_measure';
  const isPitchfork = k === 'pitchfork';
  const isCallout = k === 'text_callout';

  const anchorLabel = (idx: number): string => {
    if (isPos) return idx === 0 ? 'Entry' : idx === 1 ? 'Take Profit' : 'Stop Loss';
    if (k === 'fib_extension') return idx === 0 ? 'Swing Start' : idx === 1 ? 'Swing End' : 'Retracement';
    if (isPitchfork) return `Pivot ${idx + 1}`;
    if (isFib) return idx === 0 ? 'Price 1 (Start)' : 'Price 2 (End)';
    return `Point ${idx + 1}`;
  };

  const posMetrics = isPos && anchors.length >= 3
    ? computePositionMetrics(anchors[0]!.scaled_price, anchors[1]!.scaled_price, anchors[2]!.scaled_price, priceScale, style.position)
    : null;

  return (
    <div className="ds-backdrop" onClick={props.onCancel}>
      <div className="ds-modal" data-testid="drawing-settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ds-hdr">
          <h3>{kindDisplayName(k)} Settings</h3>
          <button type="button" className="tb-btn" onClick={props.onCancel}>✕</button>
        </div>

        <div className="ds-tabs" role="tablist">
          {(['style', 'text', 'coordinates', 'visibility'] as const).map((t) => (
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
          {/* STYLE TAB */}
          {tab === 'style' ? (
            <>
              <div className="ds-row">
                <label>Line Color &amp; Width</label>
                <div className="ds-inline">
                  <input
                    type="color"
                    className="draw-color-native"
                    value={style.color}
                    onChange={(e) => updateStyle({ ...style, color: e.target.value })}
                  />
                  <select
                    className="ds-select"
                    value={style.width}
                    onChange={(e) => updateStyle({ ...style, width: Number(e.target.value) })}
                  >
                    {[1, 1.5, 2, 3, 4, 5].map((w) => <option key={w} value={w}>{w}px</option>)}
                  </select>
                  <select
                    className="ds-select"
                    value={style.lineStyle}
                    onChange={(e) => updateStyle({ ...style, lineStyle: e.target.value as LineStyleKind })}
                  >
                    <option value="solid">Solid</option>
                    <option value="dashed">Dashed</option>
                    <option value="dotted">Dotted</option>
                  </select>
                </div>
              </div>

              {isFillable ? (
                <div className="ds-row">
                  <label>Background Fill</label>
                  <div className="ds-inline">
                    <label className="ds-check">
                      <input
                        type="checkbox"
                        checked={style.fillEnabled}
                        onChange={(e) => updateStyle({ ...style, fillEnabled: e.target.checked })}
                      />
                      Enabled
                    </label>
                    <input
                      type="color"
                      className="draw-color-native"
                      value={style.fillColor}
                      onChange={(e) => updateStyle({ ...style, fillColor: e.target.value })}
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={style.fillOpacity}
                      onChange={(e) => updateStyle({ ...style, fillOpacity: Number(e.target.value) })}
                    />
                    <span className="mono-sm">{style.fillOpacity}%</span>
                  </div>
                </div>
              ) : null}

              {(isLineLike || isFib) ? (
                <div className="ds-row">
                  <label>Line Extensions</label>
                  <div className="ds-inline">
                    <label className="ds-check">
                      <input
                        type="checkbox"
                        checked={style.extendLeft}
                        onChange={(e) => updateStyle({ ...style, extendLeft: e.target.checked })}
                      />
                      Extend Left
                    </label>
                    <label className="ds-check">
                      <input
                        type="checkbox"
                        checked={style.extendRight}
                        onChange={(e) => updateStyle({ ...style, extendRight: e.target.checked })}
                      />
                      Extend Right
                    </label>
                  </div>
                </div>
              ) : null}

              {(k === 'horizontal_line' || k === 'horizontal_ray') ? (
                <div className="ds-row">
                  <label>Price Axis Label</label>
                  <label className="ds-check">
                    <input
                      type="checkbox"
                      checked={style.showPriceLabel}
                      onChange={(e) => updateStyle({ ...style, showPriceLabel: e.target.checked })}
                    />
                    Show price label on chart
                  </label>
                </div>
              ) : null}

              {(k === 'rectangle' || k === 'parallel_channel') ? (
                <div className="ds-row">
                  <label>Midline</label>
                  <label className="ds-check">
                    <input
                      type="checkbox"
                      checked={style.showMidline}
                      onChange={(e) => updateStyle({ ...style, showMidline: e.target.checked })}
                    />
                    Show center midline
                  </label>
                </div>
              ) : null}

              {k === 'brush' ? (
                <div className="ds-row">
                  <label>Stroke Smoothing</label>
                  <label className="ds-check">
                    <input
                      type="checkbox"
                      checked={style.brushSmooth}
                      onChange={(e) => updateStyle({ ...style, brushSmooth: e.target.checked })}
                    />
                    Smooth freehand curves
                  </label>
                </div>
              ) : null}

              {isPitchfork ? (
                <>
                  <div className="ds-row">
                    <label>Pitchfork Variant</label>
                    <select
                      className="ds-select"
                      value={style.pitchforkVariant}
                      onChange={(e) => updateStyle({ ...style, pitchforkVariant: e.target.value as PitchforkVariant })}
                    >
                      <option value="standard">Standard (Andrews)</option>
                      <option value="schiff">Schiff</option>
                      <option value="modified_schiff">Modified Schiff</option>
                      <option value="inside">Inside</option>
                    </select>
                  </div>
                  <div className="ds-row">
                    <label>Std-Dev Channels</label>
                    <label className="ds-check">
                      <input
                        type="checkbox"
                        checked={style.pitchforkShowStdLevels}
                        onChange={(e) => updateStyle({ ...style, pitchforkShowStdLevels: e.target.checked })}
                      />
                      Show 0.5 / 1.5 channel levels
                    </label>
                  </div>
                </>
              ) : null}

              {isFib ? (
                <>
                  <div className="ds-row">
                    <label>Fib Trend Line</label>
                    <div className="ds-inline">
                      <label className="ds-check">
                        <input
                          type="checkbox"
                          checked={style.fibShowTrendline}
                          onChange={(e) => updateStyle({ ...style, fibShowTrendline: e.target.checked })}
                        />
                        Show
                      </label>
                      <select
                        className="ds-select"
                        value={style.fibTrendlineStyle}
                        onChange={(e) => updateStyle({ ...style, fibTrendlineStyle: e.target.value as LineStyleKind })}
                      >
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                        <option value="dotted">Dotted</option>
                      </select>
                    </div>
                  </div>
                  <div className="ds-row">
                    <label>Levels Line Style</label>
                    <div className="ds-inline">
                      <select
                        className="ds-select"
                        value={style.fibLevelWidth}
                        onChange={(e) => updateStyle({ ...style, fibLevelWidth: Number(e.target.value) })}
                      >
                        {[1, 1.2, 1.5, 2, 3].map((w) => <option key={w} value={w}>{w}px</option>)}
                      </select>
                      <select
                        className="ds-select"
                        value={style.fibLevelStyle}
                        onChange={(e) => updateStyle({ ...style, fibLevelStyle: e.target.value as LineStyleKind })}
                      >
                        <option value="solid">Solid</option>
                        <option value="dashed">Dashed</option>
                        <option value="dotted">Dotted</option>
                      </select>
                      <label className="ds-check">
                        <input
                          type="checkbox"
                          checked={style.fibReverse}
                          onChange={(e) => updateStyle({ ...style, fibReverse: e.target.checked })}
                        />
                        Reverse
                      </label>
                    </div>
                  </div>
                  <div className="ds-row">
                    <label>Display Options</label>
                    <div className="ds-inline">
                      <label className="ds-check"><input type="checkbox" checked={style.fibShowLevels} onChange={(e) => updateStyle({ ...style, fibShowLevels: e.target.checked })} />Levels</label>
                      <label className="ds-check"><input type="checkbox" checked={style.fibShowPrices} onChange={(e) => updateStyle({ ...style, fibShowPrices: e.target.checked })} />Prices</label>
                      <label className="ds-check"><input type="checkbox" checked={style.fibShowBackground} onChange={(e) => updateStyle({ ...style, fibShowBackground: e.target.checked })} />Fill</label>
                      <label className="ds-check"><input type="checkbox" checked={style.fibLogScale} onChange={(e) => updateStyle({ ...style, fibLogScale: e.target.checked })} />Log Scale</label>
                    </div>
                  </div>
                  <div className="ds-row">
                    <label>Label Font Size</label>
                    <input
                      type="number"
                      className="ds-input"
                      min={8}
                      max={18}
                      style={{ width: 70 }}
                      value={style.fibFontSize}
                      onChange={(e) => updateStyle({ ...style, fibFontSize: Math.max(8, Math.min(18, Number(e.target.value) || 10)) })}
                    />
                  </div>
                  <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', marginBottom: 4 }}>Fibonacci Levels</div>
                    {style.fibLevels.map((lv, idx) => (
                      <div key={idx} className="ds-fib-row">
                        <input
                          type="checkbox"
                          checked={lv.enabled}
                          onChange={(e) => {
                            const next = style.fibLevels.map((item, i) => (i === idx ? { ...item, enabled: e.target.checked } : item));
                            updateStyle({ ...style, fibLevels: next });
                          }}
                        />
                        <input
                          type="number"
                          step="0.001"
                          className="ds-input"
                          value={lv.ratio}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            if (!Number.isFinite(num)) return;
                            const next = style.fibLevels.map((item, i) => (i === idx ? { ...item, ratio: num } : item));
                            updateStyle({ ...style, fibLevels: next });
                          }}
                        />
                        <input
                          type="color"
                          className="draw-color-native"
                          value={lv.color}
                          onChange={(e) => {
                            const next = style.fibLevels.map((item, i) => (i === idx ? { ...item, color: e.target.value } : item));
                            updateStyle({ ...style, fibLevels: next });
                          }}
                        />
                        <button
                          type="button"
                          className="tb-btn"
                          style={{ justifySelf: 'start' }}
                          onClick={() => updateStyle({ ...style, fibLevels: style.fibLevels.filter((_, i) => i !== idx) })}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <div className="ds-inline" style={{ marginTop: 6 }}>
                      <input
                        type="number"
                        step="0.001"
                        className="ds-input"
                        style={{ width: 90 }}
                        placeholder="e.g. 0.886"
                        value={newFibRatio}
                        onChange={(e) => setNewFibRatio(e.target.value)}
                      />
                      <button
                        type="button"
                        className="tb-btn"
                        onClick={() => {
                          const num = Number(newFibRatio);
                          if (!Number.isFinite(num)) return;
                          updateStyle({ ...style, fibLevels: [...style.fibLevels, { ratio: num, enabled: true, color: style.color }] });
                          setNewFibRatio('');
                        }}
                      >
                        + Add Ratio
                      </button>
                    </div>
                  </div>
                </>
              ) : null}

              {isPos ? (
                <>
                  <div className="ds-row">
                    <label>Account Size ($)</label>
                    <input
                      type="number"
                      className="ds-input"
                      value={style.position.accountSize}
                      onChange={(e) => updateStyle({ ...style, position: { ...style.position, accountSize: Math.max(0, Number(e.target.value) || 0) } })}
                    />
                  </div>
                  <div className="ds-row">
                    <label>Risk per Trade</label>
                    <div className="ds-inline">
                      <input
                        type="number"
                        step="0.1"
                        className="ds-input"
                        style={{ width: 80 }}
                        value={style.position.riskValue}
                        onChange={(e) => updateStyle({ ...style, position: { ...style.position, riskValue: Math.max(0, Number(e.target.value) || 0) } })}
                      />
                      <select
                        className="ds-select"
                        value={style.position.riskMode}
                        onChange={(e) => updateStyle({ ...style, position: { ...style.position, riskMode: e.target.value as 'amount' | 'percent' } })}
                      >
                        <option value="percent">% of Account</option>
                        <option value="amount">Fixed $ Amount</option>
                      </select>
                    </div>
                  </div>
                  <div className="ds-row">
                    <label>Leverage / Precision</label>
                    <div className="ds-inline">
                      <input
                        type="number"
                        className="ds-input"
                        style={{ width: 70 }}
                        value={style.position.leverage}
                        onChange={(e) => updateStyle({ ...style, position: { ...style.position, leverage: Math.max(1, Number(e.target.value) || 1) } })}
                      />
                      <span className="muted">×</span>
                      <input
                        type="number"
                        className="ds-input"
                        style={{ width: 65 }}
                        min={0}
                        max={8}
                        value={style.position.qtyPrecision}
                        onChange={(e) => updateStyle({ ...style, position: { ...style.position, qtyPrecision: Math.max(0, Math.min(8, Number(e.target.value) || 0)) } })}
                      />
                      <span className="muted">decimals</span>
                    </div>
                  </div>
                  <div className="ds-row">
                    <label>Display Labels</label>
                    <div className="ds-inline">
                      <label className="ds-check"><input type="checkbox" checked={style.position.showRR} onChange={(e) => updateStyle({ ...style, position: { ...style.position, showRR: e.target.checked } })} />R:R</label>
                      <label className="ds-check"><input type="checkbox" checked={style.position.showQty} onChange={(e) => updateStyle({ ...style, position: { ...style.position, showQty: e.target.checked } })} />Qty / Lots</label>
                      <label className="ds-check"><input type="checkbox" checked={style.position.showPnl} onChange={(e) => updateStyle({ ...style, position: { ...style.position, showPnl: e.target.checked } })} />Projected P&amp;L</label>
                    </div>
                  </div>
                  {posMetrics ? (
                    <div className="ds-summary">
                      <span>R:R: <strong>{posMetrics.rr !== null ? posMetrics.rr.toFixed(2) : 'N/A'}</strong></span>
                      <span>Qty: <strong>{posMetrics.qty.toFixed(style.position.qtyPrecision)}</strong></span>
                      <span>Risk: <strong className="neg">-${posMetrics.riskAmount.toFixed(2)}</strong></span>
                      <span>Reward: <strong className="pos">+${posMetrics.rewardAmount.toFixed(2)}</strong></span>
                      <span>Notional: <strong>${posMetrics.notional.toFixed(2)}</strong></span>
                      <span>Margin: <strong>${posMetrics.marginRequired.toFixed(2)}</strong></span>
                    </div>
                  ) : null}
                </>
              ) : null}

              {isMeasure ? (
                <div className="ds-row">
                  <label>Stats Visibility</label>
                  <div className="ds-inline">
                    <label className="ds-check"><input type="checkbox" checked={style.measure.showPriceDelta} onChange={(e) => updateStyle({ ...style, measure: { ...style.measure, showPriceDelta: e.target.checked } })} />Price Delta</label>
                    <label className="ds-check"><input type="checkbox" checked={style.measure.showPercent} onChange={(e) => updateStyle({ ...style, measure: { ...style.measure, showPercent: e.target.checked } })} />% Change</label>
                    <label className="ds-check"><input type="checkbox" checked={style.measure.showBars} onChange={(e) => updateStyle({ ...style, measure: { ...style.measure, showBars: e.target.checked } })} />Bars Count</label>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}

          {/* TEXT TAB */}
          {tab === 'text' ? (
            <>
              <div className="ds-row" style={{ alignItems: 'start' }}>
                <label>Label Text</label>
                <textarea
                  className="ds-textarea"
                  placeholder="Optional annotation or note..."
                  value={style.text.text}
                  onChange={(e) => updateStyle({ ...style, text: { ...style.text, text: e.target.value } })}
                />
              </div>
              <div className="ds-row">
                <label>Font &amp; Size</label>
                <div className="ds-inline">
                  <select
                    className="ds-select"
                    value={style.text.fontFamily}
                    onChange={(e) => updateStyle({ ...style, text: { ...style.text, fontFamily: e.target.value } })}
                  >
                    <option value="system-ui, sans-serif">System Sans</option>
                    <option value="ui-monospace, monospace">Monospace</option>
                    <option value="Georgia, serif">Serif</option>
                  </select>
                  <input
                    type="number"
                    className="ds-input"
                    min={9}
                    max={28}
                    style={{ width: 65 }}
                    value={style.text.fontSize}
                    onChange={(e) => updateStyle({ ...style, text: { ...style.text, fontSize: Math.max(9, Math.min(28, Number(e.target.value) || 12)) } })}
                  />
                  <input
                    type="color"
                    className="draw-color-native"
                    value={style.text.color}
                    onChange={(e) => updateStyle({ ...style, text: { ...style.text, color: e.target.value } })}
                  />
                  <label className="ds-check"><input type="checkbox" checked={style.text.bold} onChange={(e) => updateStyle({ ...style, text: { ...style.text, bold: e.target.checked } })} /><strong>B</strong></label>
                  <label className="ds-check"><input type="checkbox" checked={style.text.italic} onChange={(e) => updateStyle({ ...style, text: { ...style.text, italic: e.target.checked } })} /><em>I</em></label>
                </div>
              </div>
              <div className="ds-row">
                <label>Alignment</label>
                <div className="ds-inline">
                  <select
                    className="ds-select"
                    value={style.text.alignH}
                    onChange={(e) => updateStyle({ ...style, text: { ...style.text, alignH: e.target.value as TextAlignH } })}
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                  <select
                    className="ds-select"
                    value={style.text.alignV}
                    onChange={(e) => updateStyle({ ...style, text: { ...style.text, alignV: e.target.value as TextAlignV } })}
                  >
                    <option value="top">Top</option>
                    <option value="middle">Middle</option>
                    <option value="bottom">Bottom</option>
                  </select>
                </div>
              </div>
              <div className="ds-row">
                <label>Text Box Styling</label>
                <div className="ds-inline">
                  <label className="ds-check"><input type="checkbox" checked={style.text.boxFill} onChange={(e) => updateStyle({ ...style, text: { ...style.text, boxFill: e.target.checked } })} />Fill</label>
                  <input type="color" className="draw-color-native" value={style.text.boxFillColor} onChange={(e) => updateStyle({ ...style, text: { ...style.text, boxFillColor: e.target.value } })} />
                  <label className="ds-check"><input type="checkbox" checked={style.text.boxBorder} onChange={(e) => updateStyle({ ...style, text: { ...style.text, boxBorder: e.target.checked } })} />Border</label>
                  <input type="color" className="draw-color-native" value={style.text.boxBorderColor} onChange={(e) => updateStyle({ ...style, text: { ...style.text, boxBorderColor: e.target.value } })} />
                </div>
              </div>
              {isCallout ? (
                <div className="ds-row">
                  <label>Pointer / Arrow</label>
                  <select
                    className="ds-select"
                    value={style.text.pointerStyle}
                    onChange={(e) => updateStyle({ ...style, text: { ...style.text, pointerStyle: e.target.value as PointerStyle } })}
                  >
                    <option value="none">None</option>
                    <option value="dot">Dot</option>
                    <option value="arrow">Arrow Line</option>
                  </select>
                </div>
              ) : null}
            </>
          ) : null}

          {/* COORDINATES TAB */}
          {tab === 'coordinates' ? (
            <>
              <div className="muted" style={{ fontSize: 11 }}>
                Edit exact market-anchored price &amp; UTC timestamp values (zero pixel drift across zoom/timeframes).
              </div>
              {anchors.slice(0, 12).map((a, idx) => (
                <div key={idx} className="ds-row">
                  <label>{anchorLabel(idx)}</label>
                  <div className="ds-inline">
                    <input
                      type="number"
                      step={1 / divisor}
                      className="ds-input"
                      style={{ width: 120 }}
                      aria-label={`${anchorLabel(idx)} price`}
                      value={a.scaled_price / divisor}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        if (!Number.isFinite(num)) return;
                        updateAnchor(idx, { ...a, scaled_price: Math.round(num * divisor), price_scale: priceScale });
                      }}
                    />
                    <input
                      type="datetime-local"
                      className="ds-input"
                      aria-label={`${anchorLabel(idx)} time`}
                      value={toUtcDatetimeLocal(a.utc_ts)}
                      onChange={(e) => {
                        const nextTs = fromUtcDatetimeLocal(e.target.value, a.utc_ts);
                        updateAnchor(idx, { ...a, utc_ts: nextTs });
                      }}
                    />
                  </div>
                </div>
              ))}
              {anchors.length > 12 ? (
                <div className="muted" style={{ fontSize: 11 }}>
                  Showing first 12 of {anchors.length} freehand stroke points.
                </div>
              ) : null}
            </>
          ) : null}

          {/* VISIBILITY TAB */}
          {tab === 'visibility' ? (
            <>
              <div className="muted" style={{ fontSize: 11 }}>
                Choose which timeframe categories display this drawing.
              </div>
              <div className="ds-vis-grid">
                {(
                  [
                    ['ticks', 'Ticks'],
                    ['seconds', 'Seconds'],
                    ['minutes', 'Minutes (1m, 5m, 15m)'],
                    ['hours', 'Hours (1h, 4h)'],
                    ['days', 'Days (1d)'],
                    ['weeks', 'Weeks'],
                    ['months', 'Months'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="ds-check">
                    <input
                      type="checkbox"
                      checked={style.visibility[key]}
                      onChange={(e) => updateStyle({ ...style, visibility: { ...style.visibility, [key]: e.target.checked } })}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </>
          ) : null}
        </div>

        <div className="ds-ftr">
          <button
            type="button"
            className="tb-btn"
            onClick={() => props.onSetDefaultTemplate(style)}
          >
            Save as Default
          </button>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="tb-btn" onClick={props.onCancel}>Cancel</button>
            <button type="button" className="tb-btn tb-primary" onClick={props.onClose}>OK</button>
          </div>
        </div>
      </div>
    </div>
  );
}
