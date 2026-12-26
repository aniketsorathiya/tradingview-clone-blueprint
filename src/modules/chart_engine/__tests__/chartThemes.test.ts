import { describe, expect, it } from 'vitest';
import { defaultChartSettings } from '../chartSettings';
import {
  BUILTIN_CHART_THEMES,
  applyThemeToChartSettings,
  createEmptyThemeStore,
  deleteCustomTheme,
  duplicateTheme,
  getAllThemes,
  isThemeEdited,
  parseImportedThemeJson,
  resetBuiltInTheme,
  upsertTheme,
} from '../chartThemes';

describe('chartThemes (15 editable presets + custom theme engine)', () => {
  it('ships all 15 exact requested presets with verified hex colors', () => {
    expect(BUILTIN_CHART_THEMES).toHaveLength(15);
    const byName = new Map(BUILTIN_CHART_THEMES.map((t) => [t.name, t]));

    expect(byName.get('TradingView Classic Dark')).toMatchObject({ bg: '#131722', bull: '#089981', bear: '#F23645', text: '#D1D4DC', gridMode: 'both' });
    expect(byName.get('Cyberpunk Premium')).toMatchObject({ bg: '#050B16', bull: '#38BDF8', bear: '#D946EF', text: '#E0F2FE', gridMode: 'none' });
    expect(byName.get('Mono (Emotion-Free)')).toMatchObject({ bg: '#000000', bull: '#D1D5DB', bear: '#4B5563', text: '#9CA3AF', gridMode: 'none' });
    expect(byName.get('Blue & Orange (Color-Blind)')).toMatchObject({ bg: '#0B0E14', bull: '#2962FF', bear: '#FF9800', text: '#CBD5E1', gridMode: 'both' });
    expect(byName.get('Catppuccin Mocha')).toMatchObject({ bg: '#1E1E2E', bull: '#A6E3A1', bear: '#F38BA8', text: '#CDD6F4', gridColor: '#313244' });
    expect(byName.get('Catppuccin Macchiato')).toMatchObject({ bg: '#24273A', bull: '#A6DA95', bear: '#ED8796', text: '#CAD3F5', gridColor: '#363A4F' });
    expect(byName.get('Catppuccin Frappe')).toMatchObject({ bg: '#303446', bull: '#A6D189', bear: '#E78284', text: '#C6D0F5', gridColor: '#414559' });
    expect(byName.get('Catppuccin Latte (Light)')).toMatchObject({ bg: '#EFF1F5', bull: '#40A02B', bear: '#D20F39', text: '#4C4F69', gridColor: '#CCD0DA', isLight: true });
    expect(byName.get('Nord (Arctic)')).toMatchObject({ bg: '#2E3440', bull: '#A3BE8C', bear: '#BF616A', text: '#D8DEE9', gridColor: '#3B4252' });
    expect(byName.get('Dracula')).toMatchObject({ bg: '#282A36', bull: '#50FA7B', bear: '#FF5555', text: '#F8F8F2', gridColor: '#44475A' });
    expect(byName.get('Gruvbox Dark')).toMatchObject({ bg: '#282828', bull: '#B8BB26', bear: '#FB4934', text: '#EBDBB2', gridColor: '#3C3836' });
    expect(byName.get('Solarized Dark')).toMatchObject({ bg: '#002B36', bull: '#859900', bear: '#DC322F', text: '#839496', gridColor: '#073642' });
    expect(byName.get('High Contrast OLED')).toMatchObject({ bg: '#000000', bull: '#00FF9C', bear: '#FF2E63', text: '#FFFFFF', gridMode: 'none' });
    expect(byName.get('Gold / Obsidian (XAUUSD Spec)')).toMatchObject({ bg: '#08090A', bull: '#E5C07B', bear: '#4B5563', text: '#E2E8F0', gridMode: 'both' });
    expect(byName.get('Matrix Phosphor')).toMatchObject({ bg: '#040804', bull: '#00FF41', bear: '#004D14', text: '#00FF41', gridColor: '#0A1F0A' });
  });

  it('supports editing built-in presets with override tracking and factory reset', () => {
    const base = BUILTIN_CHART_THEMES.find((t) => t.id === 'gold_obsidian')!;
    let store = createEmptyThemeStore();
    expect(isThemeEdited(store, base.id)).toBe(false);

    store = upsertTheme(store, { ...base, bull: '#FFD700' });
    expect(isThemeEdited(store, base.id)).toBe(true);
    expect(getAllThemes(store).find((t) => t.id === base.id)?.bull).toBe('#FFD700');

    store = resetBuiltInTheme(store, base.id);
    expect(isThemeEdited(store, base.id)).toBe(false);
    expect(getAllThemes(store).find((t) => t.id === base.id)?.bull).toBe('#E5C07B');
  });

  it('duplicates into custom themes, edits, deletes, and maps cleanly into ChartSettings', () => {
    const nord = BUILTIN_CHART_THEMES.find((t) => t.id === 'nord_arctic')!;
    const { store: s1, created } = duplicateTheme(createEmptyThemeStore(), nord, 'My Nord Pro');
    expect(created.builtIn).toBe(false);
    expect(getAllThemes(s1)).toHaveLength(16);

    const s2 = upsertTheme(s1, { ...created, bg: '#112233' });
    expect(getAllThemes(s2).find((t) => t.id === created.id)?.bg).toBe('#112233');

    const cs = applyThemeToChartSettings(getAllThemes(s2).find((t) => t.id === created.id)!, defaultChartSettings('dark'));
    expect(cs.canvas.bgColor1).toBe('#112233');
    expect(cs.symbol.bodyUp).toBe(nord.bull);
    expect(cs.symbol.bodyDown).toBe(nord.bear);

    const s3 = deleteCustomTheme(s2, created.id);
    expect(getAllThemes(s3)).toHaveLength(15);
    expect(s3.activeThemeId).toBeNull();
  });

  it('validates imported theme JSON and rejects malformed payloads', () => {
    expect(parseImportedThemeJson('{broken')).toBeNull();
    expect(parseImportedThemeJson(JSON.stringify({ name: 'Bad', bg: 'red' }))).toBeNull();

    const ok = parseImportedThemeJson(
      JSON.stringify({
        name: 'Custom Emerald',
        bg: '#010A05',
        bull: '#10B981',
        bear: '#EF4444',
        text: '#ECFDF5',
        gridMode: 'none',
      }),
    );
    expect(ok).not.toBeNull();
    expect(ok!.name).toBe('Custom Emerald');
    expect(ok!.gridMode).toBe('none');
    expect(ok!.builtIn).toBe(false);
  });
});
