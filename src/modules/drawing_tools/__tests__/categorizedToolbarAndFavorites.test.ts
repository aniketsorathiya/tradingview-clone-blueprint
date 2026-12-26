import { describe, expect, it } from 'vitest';
import { DrawingKindSchema } from '../../../contracts';
import {
  TOOL_CATALOG,
  TOOL_CATEGORIES,
  categoryForTool,
  getToolEntry,
  getToolsInCategory,
  isCursorModeId,
} from '../toolCatalog';
import {
  ALL_CHART_STYLES,
  clampBarPosition,
  defaultFavoritesState,
  reorderFavoriteItem,
  toggleFavoriteItem,
} from '../favoritesStore';
import { kindDisplayName } from '../drawingSettings';

describe('Categorized Drawing Tool Catalog', () => {
  it('organizes all 8 flyout categories with every requested tool present', () => {
    expect(TOOL_CATEGORIES.map((c) => c.id)).toEqual([
      'cursors',
      'trend_channels',
      'fib_gann_pitchfork',
      'patterns_cycles',
      'forecast_measure',
      'volume_drawings',
      'shapes',
      'annotations',
    ]);
    expect(getToolsInCategory('cursors').map((t) => t.id)).toEqual([
      'cursor_cross',
      'cursor_dot',
      'cursor_arrow',
      'cursor_demo',
      'cursor_magic',
      'cursor_eraser',
    ]);
    expect(getToolsInCategory('volume_drawings').map((t) => t.id)).toEqual([
      'anchored_vwap',
      'fixed_volume_profile',
      'anchored_volume_profile',
    ]);
    expect(getToolsInCategory('patterns_cycles').map((t) => t.id)).toContain('xabcd_pattern');
    expect(getToolsInCategory('patterns_cycles').map((t) => t.id)).toContain('elliott_impulse');
    expect(getToolsInCategory('fib_gann_pitchfork').map((t) => t.id)).toContain('schiff_pitchfork');
    expect(getToolsInCategory('shapes').map((t) => t.id)).toContain('highlighter');
    expect(getToolsInCategory('annotations').map((t) => t.id)).toContain('signpost');
  });

  it('keeps DrawingKindSchema, kindDisplayName, and TOOL_CATALOG 100% consistent', () => {
    const schemaKinds = new Set<string>(DrawingKindSchema.options);
    for (const entry of TOOL_CATALOG) {
      if (isCursorModeId(entry.id)) {
        expect(entry.isCursor).toBe(true);
        continue;
      }
      expect(schemaKinds.has(entry.id)).toBe(true);
      expect(kindDisplayName(entry.id).length).toBeGreaterThan(0);
      expect(entry.clicks).toBeGreaterThanOrEqual(1);
    }
    expect(getToolEntry('cursor')?.id).toBe('cursor_cross');
    expect(categoryForTool('anchored_vwap')).toBe('volume_drawings');
  });
});

describe('Favorites Store helpers', () => {
  it('toggles pinned items without duplicates and reorders cleanly', () => {
    const base = ['trendline', 'ray', 'rectangle'];
    expect(toggleFavoriteItem(base, 'fib_retracement')).toEqual([
      'trendline',
      'ray',
      'rectangle',
      'fib_retracement',
    ]);
    expect(toggleFavoriteItem(base, 'ray')).toEqual(['trendline', 'rectangle']);

    expect(reorderFavoriteItem(base, 2, 0)).toEqual(['rectangle', 'trendline', 'ray']);
    expect(reorderFavoriteItem(base, 0, 2)).toEqual(['ray', 'rectangle', 'trendline']);
    expect(reorderFavoriteItem(base, -1, 1)).toEqual(base);
  });

  it('clamps floating favorites bar position within chart container bounds', () => {
    expect(clampBarPosition({ x: -50, y: -10 }, 800, 600, 240, 36)).toEqual({ x: 4, y: 4 });
    expect(clampBarPosition({ x: 9999, y: 9999 }, 800, 600, 240, 36)).toEqual({ x: 560, y: 564 });
    expect(clampBarPosition({ x: 120, y: 80 }, 800, 600, 240, 36)).toEqual({ x: 120, y: 80 });
  });

  it('provides sensible defaults for tools, indicators, timeframes, and chart styles', () => {
    const def = defaultFavoritesState();
    expect(def.barVisible).toBe(true);
    expect(def.tools.length).toBeGreaterThanOrEqual(4);
    expect(def.indicators).toContain('EMA');
    expect(def.timeframes).toContain('15m');
    expect(ALL_CHART_STYLES.some((s) => s.id === 'renko')).toBe(true);
  });
});
