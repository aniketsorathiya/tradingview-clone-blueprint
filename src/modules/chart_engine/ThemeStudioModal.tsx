import { useRef, useState } from 'react';
import type { GridMode } from './chartSettings';
import {
  BUILTIN_CHART_THEMES,
  deleteCustomTheme,
  duplicateTheme,
  getAllThemes,
  isThemeEdited,
  isValidHex,
  parseImportedThemeJson,
  resetBuiltInTheme,
  upsertTheme,
  type ChartThemePreset,
  type ChartThemeStore,
} from './chartThemes';

export interface ThemeStudioModalProps {
  store: ChartThemeStore;
  onChangeStore: (next: ChartThemeStore) => void;
  onApplyPreset: (preset: ChartThemePreset) => void;
  onClose: () => void;
}

const COLOR_FIELDS: readonly { key: keyof ChartThemePreset; label: string }[] = [
  { key: 'bg', label: 'Background' },
  { key: 'oscBg', label: 'Sub-Pane BG' },
  { key: 'panel', label: 'Panel Surface' },
  { key: 'panel2', label: 'Input / Hover' },
  { key: 'border', label: 'Border / Axis' },
  { key: 'bull', label: 'Bull Candle' },
  { key: 'bear', label: 'Bear Candle' },
  { key: 'text', label: 'Text / Axis' },
  { key: 'muted', label: 'Muted Text' },
  { key: 'gridColor', label: 'Grid Color' },
  { key: 'crosshair', label: 'Crosshair' },
  { key: 'accent', label: 'Accent / Line' },
];

export function ThemeStudioModal({ store, onChangeStore, onApplyPreset, onClose }: ThemeStudioModalProps) {
  const allThemes = getAllThemes(store);
  const initial = allThemes.find((t) => t.id === store.activeThemeId) ?? allThemes[0]!;
  const [draft, setDraft] = useState<ChartThemePreset>({ ...initial });
  const [newName, setNewName] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const selectTheme = (t: ChartThemePreset) => {
    setDraft({ ...t });
    setStatusMsg(null);
    onChangeStore({ ...store, activeThemeId: t.id });
    onApplyPreset(t);
  };

  const updateDraftField = <K extends keyof ChartThemePreset>(key: K, val: ChartThemePreset[K]) => {
    const next: ChartThemePreset = { ...draft, [key]: val };
    setDraft(next);
    // Live preview immediately on chart + UI chrome when color value is valid
    if (typeof val !== 'string' || key === 'name' || key === 'gridMode' || isValidHex(val)) {
      onChangeStore({ ...upsertTheme(store, next), activeThemeId: next.id });
      onApplyPreset(next);
    }
  };

  const handleDuplicate = () => {
    const name = newName.trim() || `${draft.name} Custom`;
    const { store: nextStore, created } = duplicateTheme(store, draft, name);
    setNewName('');
    setDraft(created);
    onChangeStore(nextStore);
    onApplyPreset(created);
    setStatusMsg(`Created editable custom theme "${created.name}".`);
  };

  const handleResetBuiltIn = () => {
    const factory = BUILTIN_CHART_THEMES.find((b) => b.id === draft.id);
    if (!factory) return;
    const nextStore = resetBuiltInTheme(store, draft.id);
    setDraft({ ...factory });
    onChangeStore({ ...nextStore, activeThemeId: factory.id });
    onApplyPreset(factory);
    setStatusMsg(`Reset "${factory.name}" to factory colors.`);
  };

  const handleDeleteCustom = () => {
    if (draft.builtIn) return;
    const nextStore = deleteCustomTheme(store, draft.id);
    const fallback = getAllThemes(nextStore)[0]!;
    setDraft({ ...fallback });
    onChangeStore({ ...nextStore, activeThemeId: fallback.id });
    onApplyPreset(fallback);
    setStatusMsg(`Deleted "${draft.name}".`);
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meridian-theme-${draft.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg(`Exported "${draft.name}" JSON.`);
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const parsed = parseImportedThemeJson(text);
    if (!parsed) {
      setStatusMsg('Invalid theme JSON (requires name + valid #RRGGBB bg/bull/bear/text).');
      return;
    }
    const nextStore = { ...upsertTheme(store, parsed), activeThemeId: parsed.id };
    setDraft(parsed);
    onChangeStore(nextStore);
    onApplyPreset(parsed);
    setStatusMsg(`Imported "${parsed.name}".`);
  };

  return (
    <div className="ds-backdrop" onClick={onClose}>
      <div
        className="ds-modal"
        data-testid="theme-studio-modal"
        style={{ width: 'min(920px, 96vw)', maxHeight: '90vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ds-hdr">
          <h3>Theme Studio — 15 Editable Presets + Custom Themes</h3>
          <button type="button" className="tb-btn" onClick={onClose}>✕</button>
        </div>

        <div className="ts-layout">
          {/* Left: Visual Preset Swatch Gallery */}
          <div className="ts-gallery">
            {allThemes.map((t, i) => {
              const active = t.id === draft.id;
              const edited = t.builtIn && isThemeEdited(store, t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`theme-card-${t.id}`}
                  className={`ts-card ${active ? 'ts-card-active' : ''}`}
                  onClick={() => selectTheme(t)}
                >
                  <div
                    className="ts-swatch"
                    style={{
                      background: t.bg,
                      borderColor: t.border,
                    }}
                  >
                    {t.gridMode !== 'none' ? (
                      <div
                        className="ts-swatch-grid"
                        style={{
                          backgroundImage: `linear-gradient(to right, ${t.gridColor} 1px, transparent 1px), linear-gradient(to bottom, ${t.gridColor} 1px, transparent 1px)`,
                        }}
                      />
                    ) : null}
                    <svg viewBox="0 0 64 28" className="ts-swatch-candles" aria-hidden="true">
                      <line x1="12" y1="6" x2="12" y2="23" stroke={t.bear} strokeWidth="1.5" />
                      <rect x="9" y="10" width="6" height="9" fill={t.bear} />
                      <line x1="25" y1="4" x2="25" y2="21" stroke={t.bull} strokeWidth="1.5" />
                      <rect x="22" y="7" width="6" height="10" fill={t.bull} />
                      <line x1="38" y1="8" x2="38" y2="25" stroke={t.bear} strokeWidth="1.5" />
                      <rect x="35" y="12" width="6" height="9" fill={t.bear} />
                      <line x1="51" y1="2" x2="51" y2="19" stroke={t.bull} strokeWidth="1.5" />
                      <rect x="48" y="4" width="6" height="11" fill={t.bull} />
                    </svg>
                    <span className="ts-accent-bar" style={{ background: t.accent }} />
                  </div>
                  <div className="ts-card-meta">
                    <span className="ts-card-name">
                      {t.builtIn ? `${i + 1}. ` : '★ '}
                      {t.name}
                    </span>
                    <span className="mono-dim" style={{ fontSize: 10 }}>
                      {edited ? 'Edited' : !t.builtIn ? 'Custom' : t.isLight ? 'Light' : 'Dark'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Live Theme Customizer & Editor */}
          <div className="ts-editor">
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                className="ds-input"
                aria-label="Theme name"
                style={{ flex: 1, minWidth: 160, fontWeight: 600 }}
                value={draft.name}
                onChange={(e) => updateDraftField('name', e.target.value)}
              />
              <select
                className="ds-select"
                aria-label="Theme polarity"
                value={draft.isLight ? 'light' : 'dark'}
                onChange={(e) => updateDraftField('isLight', e.target.value === 'light')}
              >
                <option value="dark">Dark UI</option>
                <option value="light">Light UI</option>
              </select>
              <select
                className="ds-select"
                aria-label="Theme grid mode"
                value={draft.gridMode}
                onChange={(e) => updateDraftField('gridMode', e.target.value as GridMode)}
              >
                <option value="both">Grid: Both</option>
                <option value="horz">Grid: Horz</option>
                <option value="vert">Grid: Vert</option>
                <option value="none">Grid: Hidden</option>
              </select>
            </div>

            <div className="ts-color-grid">
              {COLOR_FIELDS.map(({ key, label }) => {
                const rawVal = String(draft[key]);
                const pickerVal = isValidHex(rawVal) ? rawVal : '#000000';
                return (
                  <label key={key} className="ts-color-row">
                    <span>{label}</span>
                    <div className="ts-color-inputs">
                      <input
                        type="color"
                        aria-label={`${label} color picker`}
                        className="draw-color-native"
                        value={pickerVal}
                        onChange={(e) => updateDraftField(key, e.target.value.toUpperCase() as never)}
                      />
                      <input
                        type="text"
                        aria-label={`${label} hex`}
                        className="ds-input"
                        style={{ width: 76, fontFamily: 'ui-monospace, monospace', fontSize: 11 }}
                        value={rawVal}
                        onChange={(e) => updateDraftField(key, e.target.value as never)}
                      />
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="ts-actions">
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <input
                  className="ds-input"
                  style={{ width: 150, fontSize: 11 }}
                  placeholder="New custom theme name…"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                />
                <button type="button" className="tb-btn tb-primary" onClick={handleDuplicate}>
                  + Duplicate as Custom
                </button>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {draft.builtIn ? (
                  <button
                    type="button"
                    className="tb-btn"
                    disabled={!isThemeEdited(store, draft.id)}
                    onClick={handleResetBuiltIn}
                  >
                    ↺ Reset Preset
                  </button>
                ) : (
                  <button type="button" className="tb-btn" onClick={handleDeleteCustom}>
                    Delete Theme
                  </button>
                )}
                <button type="button" className="tb-btn" onClick={handleExport}>Export JSON</button>
                <button type="button" className="tb-btn" onClick={() => fileRef.current?.click()}>Import JSON</button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="application/json,.json"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportFile(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            {statusMsg ? (
              <div className="mono-dim" style={{ fontSize: 11, color: 'var(--ok)' }}>
                {statusMsg}
              </div>
            ) : null}
          </div>
        </div>

        <div className="ds-ftr">
          <span className="mono-dim" style={{ fontSize: 11 }}>
            Every edit applies live and saves automatically (+ Ctrl+S persists in workspace snapshot).
          </span>
          <button type="button" className="tb-btn tb-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
