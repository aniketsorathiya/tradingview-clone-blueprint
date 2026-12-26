import { hexToRgba } from '../drawing_tools/drawingSettings';
import type { ChartSettings, GridMode } from './chartSettings';

export interface ChartThemePreset {
  id: string;
  name: string;
  isLight: boolean;
  builtIn: boolean;
  bg: string;
  oscBg: string;
  panel: string;
  panel2: string;
  border: string;
  bull: string;
  bear: string;
  text: string;
  muted: string;
  gridMode: GridMode;
  gridColor: string;
  accent: string;
  crosshair: string;
}

export interface ChartThemeStore {
  /** Active theme ID, or null when using default platform Light/Dark switch. */
  activeThemeId: string | null;
  /** User edits applied on top of any built-in preset ID (keeps factory reset possible). */
  overridesById: Record<string, ChartThemePreset>;
  /** User-created / duplicated custom themes. */
  customThemes: ChartThemePreset[];
}

export const BUILTIN_CHART_THEMES: readonly ChartThemePreset[] = [
  {
    id: 'tv_classic_dark',
    name: 'TradingView Classic Dark',
    isLight: false,
    builtIn: true,
    bg: '#131722',
    oscBg: '#0f131d',
    panel: '#131722',
    panel2: '#1e222d',
    border: '#2a2e39',
    bull: '#089981',
    bear: '#F23645',
    text: '#D1D4DC',
    muted: '#787B86',
    gridMode: 'both',
    gridColor: '#232734',
    accent: '#2962FF',
    crosshair: '#787B86',
  },
  {
    id: 'cyberpunk_premium',
    name: 'Cyberpunk Premium',
    isLight: false,
    builtIn: true,
    bg: '#050B16',
    oscBg: '#03070f',
    panel: '#081020',
    panel2: '#0f1c34',
    border: '#1c2d4a',
    bull: '#38BDF8',
    bear: '#D946EF',
    text: '#E0F2FE',
    muted: '#7BA4C4',
    gridMode: 'none',
    gridColor: '#102038',
    accent: '#38BDF8',
    crosshair: '#38BDF8',
  },
  {
    id: 'mono_emotion_free',
    name: 'Mono (Emotion-Free)',
    isLight: false,
    builtIn: true,
    bg: '#000000',
    oscBg: '#070707',
    panel: '#0a0a0a',
    panel2: '#171717',
    border: '#262626',
    bull: '#D1D5DB',
    bear: '#4B5563',
    text: '#9CA3AF',
    muted: '#6B7280',
    gridMode: 'none',
    gridColor: '#1f2937',
    accent: '#D1D5DB',
    crosshair: '#6B7280',
  },
  {
    id: 'blue_orange_cb',
    name: 'Blue & Orange (Color-Blind)',
    isLight: false,
    builtIn: true,
    bg: '#0B0E14',
    oscBg: '#080b10',
    panel: '#0e121a',
    panel2: '#181f2c',
    border: '#242c3c',
    bull: '#2962FF',
    bear: '#FF9800',
    text: '#CBD5E1',
    muted: '#7C8BA1',
    gridMode: 'both',
    gridColor: '#1b2230',
    accent: '#2962FF',
    crosshair: '#64748B',
  },
  {
    id: 'catppuccin_mocha',
    name: 'Catppuccin Mocha',
    isLight: false,
    builtIn: true,
    bg: '#1E1E2E',
    oscBg: '#181825',
    panel: '#181825',
    panel2: '#252538',
    border: '#313244',
    bull: '#A6E3A1',
    bear: '#F38BA8',
    text: '#CDD6F4',
    muted: '#9399B2',
    gridMode: 'both',
    gridColor: '#313244',
    accent: '#89B4FA',
    crosshair: '#7F849C',
  },
  {
    id: 'catppuccin_macchiato',
    name: 'Catppuccin Macchiato',
    isLight: false,
    builtIn: true,
    bg: '#24273A',
    oscBg: '#1e2030',
    panel: '#1e2030',
    panel2: '#2d3147',
    border: '#363A4F',
    bull: '#A6DA95',
    bear: '#ED8796',
    text: '#CAD3F5',
    muted: '#939AB7',
    gridMode: 'both',
    gridColor: '#363A4F',
    accent: '#8AADF4',
    crosshair: '#8087A2',
  },
  {
    id: 'catppuccin_frappe',
    name: 'Catppuccin Frappe',
    isLight: false,
    builtIn: true,
    bg: '#303446',
    oscBg: '#292c3c',
    panel: '#292c3c',
    panel2: '#383d52',
    border: '#414559',
    bull: '#A6D189',
    bear: '#E78284',
    text: '#C6D0F5',
    muted: '#949CBB',
    gridMode: 'both',
    gridColor: '#414559',
    accent: '#8CAAEE',
    crosshair: '#838BA7',
  },
  {
    id: 'catppuccin_latte',
    name: 'Catppuccin Latte (Light)',
    isLight: true,
    builtIn: true,
    bg: '#EFF1F5',
    oscBg: '#e6e9ef',
    panel: '#e6e9ef',
    panel2: '#dce0e8',
    border: '#CCD0DA',
    bull: '#40A02B',
    bear: '#D20F39',
    text: '#4C4F69',
    muted: '#6C6F85',
    gridMode: 'both',
    gridColor: '#CCD0DA',
    accent: '#1E66F5',
    crosshair: '#7C7F93',
  },
  {
    id: 'nord_arctic',
    name: 'Nord (Arctic)',
    isLight: false,
    builtIn: true,
    bg: '#2E3440',
    oscBg: '#272c36',
    panel: '#272c36',
    panel2: '#353c4a',
    border: '#3B4252',
    bull: '#A3BE8C',
    bear: '#BF616A',
    text: '#D8DEE9',
    muted: '#96A0B5',
    gridMode: 'both',
    gridColor: '#3B4252',
    accent: '#88C0D0',
    crosshair: '#7E8AA0',
  },
  {
    id: 'dracula',
    name: 'Dracula',
    isLight: false,
    builtIn: true,
    bg: '#282A36',
    oscBg: '#21222c',
    panel: '#21222c',
    panel2: '#343746',
    border: '#44475A',
    bull: '#50FA7B',
    bear: '#FF5555',
    text: '#F8F8F2',
    muted: '#9EA6C4',
    gridMode: 'both',
    gridColor: '#44475A',
    accent: '#BD93F9',
    crosshair: '#6272A4',
  },
  {
    id: 'gruvbox_dark',
    name: 'Gruvbox Dark',
    isLight: false,
    builtIn: true,
    bg: '#282828',
    oscBg: '#1d2021',
    panel: '#222222',
    panel2: '#32302f',
    border: '#3C3836',
    bull: '#B8BB26',
    bear: '#FB4934',
    text: '#EBDBB2',
    muted: '#A89984',
    gridMode: 'both',
    gridColor: '#3C3836',
    accent: '#FABD2F',
    crosshair: '#928374',
  },
  {
    id: 'solarized_dark',
    name: 'Solarized Dark',
    isLight: false,
    builtIn: true,
    bg: '#002B36',
    oscBg: '#00212b',
    panel: '#00252f',
    panel2: '#073642',
    border: '#0c4352',
    bull: '#859900',
    bear: '#DC322F',
    text: '#839496',
    muted: '#657B83',
    gridMode: 'both',
    gridColor: '#073642',
    accent: '#268BD2',
    crosshair: '#586E75',
  },
  {
    id: 'high_contrast_oled',
    name: 'High Contrast OLED',
    isLight: false,
    builtIn: true,
    bg: '#000000',
    oscBg: '#050505',
    panel: '#050505',
    panel2: '#121212',
    border: '#262626',
    bull: '#00FF9C',
    bear: '#FF2E63',
    text: '#FFFFFF',
    muted: '#9CA3AF',
    gridMode: 'none',
    gridColor: '#1a1a1a',
    accent: '#00FF9C',
    crosshair: '#FFFFFF',
  },
  {
    id: 'gold_obsidian',
    name: 'Gold / Obsidian (XAUUSD Spec)',
    isLight: false,
    builtIn: true,
    bg: '#08090A',
    oscBg: '#050607',
    panel: '#0d0f12',
    panel2: '#16191e',
    border: '#22262e',
    bull: '#E5C07B',
    bear: '#4B5563',
    text: '#E2E8F0',
    muted: '#8B95A5',
    gridMode: 'both',
    gridColor: '#161920',
    accent: '#E5C07B',
    crosshair: '#94A3B8',
  },
  {
    id: 'matrix_phosphor',
    name: 'Matrix Phosphor',
    isLight: false,
    builtIn: true,
    bg: '#040804',
    oscBg: '#020502',
    panel: '#060c06',
    panel2: '#0b180b',
    border: '#123318',
    bull: '#00FF41',
    bear: '#004D14',
    text: '#00FF41',
    muted: '#1ea844',
    gridMode: 'both',
    gridColor: '#0A1F0A',
    accent: '#00FF41',
    crosshair: '#00CC33',
  },
];

export const THEME_STORE_STORAGE_KEY = 'meridian_theme_store_v1';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHex(v: string): boolean {
  return HEX_RE.test(v.trim());
}

export function createEmptyThemeStore(): ChartThemeStore {
  return {
    activeThemeId: null,
    overridesById: {},
    customThemes: [],
  };
}

export function getAllThemes(store: ChartThemeStore): ChartThemePreset[] {
  const builtins = BUILTIN_CHART_THEMES.map((b) => store.overridesById[b.id] ?? b);
  return [...builtins, ...store.customThemes];
}

export function findThemeById(store: ChartThemeStore, id: string | null): ChartThemePreset | null {
  if (!id) return null;
  const override = store.overridesById[id];
  if (override) return override;
  const builtin = BUILTIN_CHART_THEMES.find((b) => b.id === id);
  if (builtin) return builtin;
  return store.customThemes.find((c) => c.id === id) ?? null;
}

export function isThemeEdited(store: ChartThemeStore, id: string): boolean {
  return Boolean(store.overridesById[id]);
}

export function upsertTheme(store: ChartThemeStore, next: ChartThemePreset): ChartThemeStore {
  if (next.builtIn) {
    return {
      ...store,
      overridesById: {
        ...store.overridesById,
        [next.id]: { ...next },
      },
    };
  }
  const exists = store.customThemes.some((c) => c.id === next.id);
  return {
    ...store,
    customThemes: exists
      ? store.customThemes.map((c) => (c.id === next.id ? { ...next } : c))
      : [...store.customThemes, { ...next }],
  };
}

export function resetBuiltInTheme(store: ChartThemeStore, id: string): ChartThemeStore {
  if (!store.overridesById[id]) return store;
  const copy = { ...store.overridesById };
  delete copy[id];
  return { ...store, overridesById: copy };
}

export function duplicateTheme(store: ChartThemeStore, source: ChartThemePreset, name: string): { store: ChartThemeStore; created: ChartThemePreset } {
  const id = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const created: ChartThemePreset = {
    ...source,
    id,
    name: name.trim() || `${source.name} Copy`,
    builtIn: false,
  };
  return {
    store: {
      ...store,
      activeThemeId: id,
      customThemes: [...store.customThemes, created],
    },
    created,
  };
}

export function deleteCustomTheme(store: ChartThemeStore, id: string): ChartThemeStore {
  const nextCustom = store.customThemes.filter((c) => c.id !== id);
  return {
    ...store,
    activeThemeId: store.activeThemeId === id ? null : store.activeThemeId,
    customThemes: nextCustom,
  };
}

export function mergeThemeStore(raw: unknown): ChartThemeStore {
  const base = createEmptyThemeStore();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<ChartThemeStore>;
  return {
    activeThemeId: typeof obj.activeThemeId === 'string' ? obj.activeThemeId : null,
    overridesById: obj.overridesById && typeof obj.overridesById === 'object' ? obj.overridesById : {},
    customThemes: Array.isArray(obj.customThemes) ? obj.customThemes : [],
  };
}

export function applyThemeToChartSettings(preset: ChartThemePreset, prev: ChartSettings): ChartSettings {
  return {
    ...prev,
    symbol: {
      ...prev.symbol,
      bodyUp: preset.bull,
      borderUp: preset.bull,
      wickUp: preset.bull,
      bodyDown: preset.bear,
      borderDown: preset.bear,
      wickDown: preset.bear,
      lineColor: preset.accent,
    },
    canvas: {
      ...prev.canvas,
      bgMode: 'solid',
      bgColor1: preset.bg,
      bgColor2: preset.oscBg,
      gridMode: preset.gridMode,
      gridColor: preset.gridColor,
      crosshairColor: preset.crosshair,
      axisBorderColor: preset.border,
    },
  };
}

const CSS_VARS = [
  '--bg',
  '--panel',
  '--panel-2',
  '--border',
  '--text',
  '--muted',
  '--accent',
  '--ok',
  '--err',
  '--tv-hover',
  '--tv-active-bg',
] as const;

export function applyThemeCssVars(preset: ChartThemePreset): void {
  const root = document.documentElement;
  root.dataset.theme = preset.isLight ? 'light' : 'dark';
  root.style.setProperty('--bg', preset.bg);
  root.style.setProperty('--panel', preset.panel);
  root.style.setProperty('--panel-2', preset.panel2);
  root.style.setProperty('--border', preset.border);
  root.style.setProperty('--text', preset.text);
  root.style.setProperty('--muted', preset.muted);
  root.style.setProperty('--accent', preset.accent);
  root.style.setProperty('--ok', preset.bull);
  root.style.setProperty('--err', preset.bear);
  root.style.setProperty('--tv-hover', preset.panel2);
  root.style.setProperty('--tv-active-bg', hexToRgba(preset.accent, preset.isLight ? 0.16 : 0.22));
}

export function clearThemeCssVars(): void {
  const root = document.documentElement;
  for (const v of CSS_VARS) {
    root.style.removeProperty(v);
  }
}

export function parseImportedThemeJson(jsonText: string): ChartThemePreset | null {
  try {
    const o = JSON.parse(jsonText) as Partial<ChartThemePreset>;
    if (!o || typeof o !== 'object' || typeof o.name !== 'string') return null;
    if (
      !isValidHex(String(o.bg ?? '')) ||
      !isValidHex(String(o.bull ?? '')) ||
      !isValidHex(String(o.bear ?? '')) ||
      !isValidHex(String(o.text ?? ''))
    ) {
      return null;
    }
    const base = BUILTIN_CHART_THEMES[0]!;
    return {
      id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: o.name.trim() || 'Imported Theme',
      isLight: Boolean(o.isLight),
      builtIn: false,
      bg: o.bg!,
      oscBg: isValidHex(String(o.oscBg ?? '')) ? o.oscBg! : o.bg!,
      panel: isValidHex(String(o.panel ?? '')) ? o.panel! : o.bg!,
      panel2: isValidHex(String(o.panel2 ?? '')) ? o.panel2! : base.panel2,
      border: isValidHex(String(o.border ?? '')) ? o.border! : base.border,
      bull: o.bull!,
      bear: o.bear!,
      text: o.text!,
      muted: isValidHex(String(o.muted ?? '')) ? o.muted! : o.text!,
      gridMode: o.gridMode === 'none' || o.gridMode === 'vert' || o.gridMode === 'horz' ? o.gridMode : 'both',
      gridColor: isValidHex(String(o.gridColor ?? '')) ? o.gridColor! : base.gridColor,
      accent: isValidHex(String(o.accent ?? '')) ? o.accent! : o.bull!,
      crosshair: isValidHex(String(o.crosshair ?? '')) ? o.crosshair! : o.text!,
    };
  } catch {
    return null;
  }
}
