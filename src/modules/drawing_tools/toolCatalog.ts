import type { DrawingKind } from '../../contracts';

export type CursorModeId =
  | 'cursor_cross'
  | 'cursor_dot'
  | 'cursor_arrow'
  | 'cursor_demo'
  | 'cursor_magic'
  | 'cursor_eraser';

export type ToolCategoryId =
  | 'cursors'
  | 'trend_channels'
  | 'fib_gann_pitchfork'
  | 'patterns_cycles'
  | 'forecast_measure'
  | 'volume_drawings'
  | 'shapes'
  | 'annotations';

export type AnyToolId = DrawingKind | CursorModeId | 'cursor';

export interface ToolCatalogEntry {
  id: DrawingKind | CursorModeId;
  category: ToolCategoryId;
  label: string;
  short: string;
  clicks: number;
  shortcut?: string;
  isCursor?: boolean;
  isFreehand?: boolean;
}

export interface ToolCategoryDef {
  id: ToolCategoryId;
  title: string;
  short: string;
  defaultTool: DrawingKind | CursorModeId;
}

export const TOOL_CATEGORIES: readonly ToolCategoryDef[] = [
  { id: 'cursors', title: 'Cursors', short: '✛', defaultTool: 'cursor_cross' },
  { id: 'trend_channels', title: 'Trend Lines & Channels', short: '╱', defaultTool: 'trendline' },
  { id: 'fib_gann_pitchfork', title: 'Fibonacci, Gann & Pitchforks', short: 'Fib', defaultTool: 'fib_retracement' },
  { id: 'patterns_cycles', title: 'Patterns & Cycles', short: 'XAB', defaultTool: 'xabcd_pattern' },
  { id: 'forecast_measure', title: 'Forecasting & Measurement', short: 'L/S', defaultTool: 'long_position' },
  { id: 'volume_drawings', title: 'Volume-Based Drawings', short: 'AVW', defaultTool: 'anchored_vwap' },
  { id: 'shapes', title: 'Geometric Shapes', short: '▭', defaultTool: 'brush' },
  { id: 'annotations', title: 'Annotation Tools', short: 'T', defaultTool: 'text_callout' },
];

export const TOOL_CATALOG: readonly ToolCatalogEntry[] = [
  // 1. Cursors
  { id: 'cursor_cross', category: 'cursors', label: 'Cross (Crosshair / Pan / Select)', short: '✛', clicks: 0, isCursor: true },
  { id: 'cursor_dot', category: 'cursors', label: 'Dot Cursor', short: '•', clicks: 0, isCursor: true },
  { id: 'cursor_arrow', category: 'cursors', label: 'Arrow Pointer', short: '↖', clicks: 0, isCursor: true },
  { id: 'cursor_demo', category: 'cursors', label: 'Demonstration (Laser Ring)', short: '◎', clicks: 0, isCursor: true },
  { id: 'cursor_magic', category: 'cursors', label: 'Magic (Smart Snap Cursor)', short: '✦', clicks: 0, isCursor: true },
  { id: 'cursor_eraser', category: 'cursors', label: 'Eraser (Click Drawing to Delete)', short: '⌫', clicks: 0, isCursor: true },

  // 2. Trend Lines & Channels
  { id: 'trendline', category: 'trend_channels', label: 'Trend Line (2 clicks)', short: '╱', clicks: 2, shortcut: 'Alt+T' },
  { id: 'ray', category: 'trend_channels', label: 'Ray (2 clicks)', short: '↗', clicks: 2 },
  { id: 'info_line', category: 'trend_channels', label: 'Info Line (2 clicks)', short: 'i╱', clicks: 2 },
  { id: 'extended_line', category: 'trend_channels', label: 'Extended Line (2 clicks)', short: '⟷', clicks: 2 },
  { id: 'horizontal_line', category: 'trend_channels', label: 'Horizontal Line (1 click)', short: '―', clicks: 1, shortcut: 'Alt+H' },
  { id: 'horizontal_ray', category: 'trend_channels', label: 'Horizontal Ray (1 click)', short: '→', clicks: 1, shortcut: 'Alt+J' },
  { id: 'vertical_line', category: 'trend_channels', label: 'Vertical Line (1 click)', short: '│', clicks: 1, shortcut: 'Alt+V' },
  { id: 'crossline', category: 'trend_channels', label: 'Crossline (1 click)', short: '+', clicks: 1, shortcut: 'Alt+C' },
  { id: 'parallel_channel', category: 'trend_channels', label: 'Parallel Channel (3 clicks)', short: '⫽', clicks: 3 },
  { id: 'regression_trend', category: 'trend_channels', label: 'Regression Trend (2 clicks)', short: 'Reg', clicks: 2 },
  { id: 'flat_top_bottom', category: 'trend_channels', label: 'Flat Top/Bottom (3 clicks)', short: 'FTB', clicks: 3 },
  { id: 'disjoint_channel', category: 'trend_channels', label: 'Disjoint Channel (3 clicks)', short: 'DCh', clicks: 3 },

  // 3. Fibonacci, Gann & Pitchforks
  { id: 'fib_retracement', category: 'fib_gann_pitchfork', label: 'Fib Retracement (2 clicks)', short: 'Fib', clicks: 2, shortcut: 'Alt+F' },
  { id: 'fib_extension', category: 'fib_gann_pitchfork', label: 'Trend-Based Fib Extension (3 clicks)', short: 'FEx', clicks: 3 },
  { id: 'fib_channel', category: 'fib_gann_pitchfork', label: 'Fib Channel (3 clicks)', short: 'FCh', clicks: 3 },
  { id: 'fib_time_zone', category: 'fib_gann_pitchfork', label: 'Fib Time Zone (2 clicks)', short: 'FTZ', clicks: 2 },
  { id: 'speed_fan', category: 'fib_gann_pitchfork', label: 'Speed Resistance Fan (2 clicks)', short: 'SpF', clicks: 2 },
  { id: 'speed_arcs', category: 'fib_gann_pitchfork', label: 'Speed Resistance Arcs (2 clicks)', short: 'SpA', clicks: 2 },
  { id: 'gann_box', category: 'fib_gann_pitchfork', label: 'Gann Box (2 clicks)', short: 'GBx', clicks: 2 },
  { id: 'gann_square', category: 'fib_gann_pitchfork', label: 'Gann Square (2 clicks)', short: 'GSq', clicks: 2 },
  { id: 'gann_fan', category: 'fib_gann_pitchfork', label: 'Gann Fan (2 clicks)', short: 'GN', clicks: 2 },
  { id: 'pitchfork', category: 'fib_gann_pitchfork', label: 'Pitchfork (3 pivots)', short: '⋔', clicks: 3 },
  { id: 'schiff_pitchfork', category: 'fib_gann_pitchfork', label: 'Schiff Pitchfork (3 pivots)', short: 'SPf', clicks: 3 },
  { id: 'modified_schiff_pitchfork', category: 'fib_gann_pitchfork', label: 'Modified Schiff Pitchfork (3 pivots)', short: 'MSP', clicks: 3 },
  { id: 'inside_pitchfork', category: 'fib_gann_pitchfork', label: 'Inside Pitchfork (3 pivots)', short: 'IPf', clicks: 3 },

  // 4. Patterns & Cycles
  { id: 'xabcd_pattern', category: 'patterns_cycles', label: 'XABCD Pattern (5 pivots)', short: 'XAB', clicks: 5 },
  { id: 'cypher_pattern', category: 'patterns_cycles', label: 'Cypher Pattern (5 pivots)', short: 'Cyp', clicks: 5 },
  { id: 'head_and_shoulders', category: 'patterns_cycles', label: 'Head & Shoulders (5 pivots)', short: 'H&S', clicks: 5 },
  { id: 'abcd_pattern', category: 'patterns_cycles', label: 'ABCD Pattern (4 pivots)', short: 'ABC', clicks: 4 },
  { id: 'triangle_pattern', category: 'patterns_cycles', label: 'Triangle Pattern (4 pivots)', short: '△', clicks: 4 },
  { id: 'three_drives', category: 'patterns_cycles', label: 'Three Drives (5 pivots)', short: '3Dr', clicks: 5 },
  { id: 'elliott_impulse', category: 'patterns_cycles', label: 'Elliott Impulse Wave 1-5 (6 pivots)', short: 'EW5', clicks: 6 },
  { id: 'elliott_correction', category: 'patterns_cycles', label: 'Elliott Correction A-B-C (4 pivots)', short: 'EWA', clicks: 4 },
  { id: 'cyclic_lines', category: 'patterns_cycles', label: 'Cyclic Lines (2 clicks)', short: 'Cyc', clicks: 2 },
  { id: 'time_cycles', category: 'patterns_cycles', label: 'Time Cycles (2 clicks)', short: 'TCy', clicks: 2 },
  { id: 'sine_line', category: 'patterns_cycles', label: 'Sine Line (2 clicks)', short: '∿', clicks: 2 },

  // 5. Forecasting & Measurement
  { id: 'long_position', category: 'forecast_measure', label: 'Long Position (3 clicks: Entry, TP, SL)', short: 'Lng', clicks: 3 },
  { id: 'short_position', category: 'forecast_measure', label: 'Short Position (3 clicks: Entry, TP, SL)', short: 'Sht', clicks: 3 },
  { id: 'position_forecast', category: 'forecast_measure', label: 'Position Forecast (3 clicks)', short: 'Frc', clicks: 3 },
  { id: 'bars_pattern', category: 'forecast_measure', label: 'Bars Pattern / Ghost Copy (3 clicks)', short: 'PT', clicks: 3 },
  { id: 'ghost_feed', category: 'forecast_measure', label: 'Ghost Feed (2 clicks)', short: 'GhF', clicks: 2 },
  { id: 'sector_tool', category: 'forecast_measure', label: 'Sector (3 clicks)', short: 'Sec', clicks: 3 },
  { id: 'price_date_measure', category: 'forecast_measure', label: 'Measure (2 clicks)', short: '📏', clicks: 2, shortcut: 'Shift+Click' },
  { id: 'price_range', category: 'forecast_measure', label: 'Price Range (2 clicks)', short: 'ΔP', clicks: 2 },
  { id: 'date_range', category: 'forecast_measure', label: 'Date Range (2 clicks)', short: 'ΔT', clicks: 2 },

  // 6. Volume-Based Drawings
  { id: 'anchored_vwap', category: 'volume_drawings', label: 'Anchored VWAP (1 click)', short: 'AV', clicks: 1 },
  { id: 'fixed_volume_profile', category: 'volume_drawings', label: 'Fixed-Range Volume Profile (2 clicks)', short: 'VP', clicks: 2 },
  { id: 'anchored_volume_profile', category: 'volume_drawings', label: 'Anchored Volume Profile (1 click)', short: 'AVP', clicks: 1 },

  // 7. Geometric Shapes
  { id: 'brush', category: 'shapes', label: 'Brush / Freehand (drag)', short: '✎', clicks: 1, isFreehand: true },
  { id: 'highlighter', category: 'shapes', label: 'Highlighter (drag)', short: 'HL', clicks: 1, isFreehand: true },
  { id: 'arrow_line', category: 'shapes', label: 'Arrow (2 clicks)', short: '➜', clicks: 2 },
  { id: 'arrow_marker', category: 'shapes', label: 'Arrow Marker (1 click)', short: '➤', clicks: 1 },
  { id: 'rectangle', category: 'shapes', label: 'Rectangle (2 clicks)', short: '▭', clicks: 2, shortcut: 'Alt+Shift+R' },
  { id: 'rotated_rectangle', category: 'shapes', label: 'Rotated Rectangle (3 clicks)', short: '◇', clicks: 3 },
  { id: 'path_tool', category: 'shapes', label: 'Path (4 clicks)', short: 'Pth', clicks: 4 },
  { id: 'circle', category: 'shapes', label: 'Circle (2 clicks)', short: '○', clicks: 2 },
  { id: 'ellipse', category: 'shapes', label: 'Ellipse (2 clicks)', short: '◯', clicks: 2 },
  { id: 'polyline', category: 'shapes', label: 'Polyline (4 clicks)', short: 'Pln', clicks: 4 },
  { id: 'curve', category: 'shapes', label: 'Curve (3 clicks)', short: 'Crv', clicks: 3 },
  { id: 'double_curve', category: 'shapes', label: 'Double Curve (4 clicks)', short: 'DCr', clicks: 4 },
  { id: 'arc', category: 'shapes', label: 'Arc (3 clicks)', short: '⌒', clicks: 3 },

  // 8. Annotation Tools
  { id: 'text_callout', category: 'annotations', label: 'Text (1 click)', short: 'T', clicks: 1 },
  { id: 'anchored_text', category: 'annotations', label: 'Anchored Text (1 click)', short: 'AT', clicks: 1 },
  { id: 'note', category: 'annotations', label: 'Note (1 click)', short: 'Nt', clicks: 1 },
  { id: 'price_note', category: 'annotations', label: 'Price Note (2 clicks)', short: 'PN', clicks: 2 },
  { id: 'pin_marker', category: 'annotations', label: 'Pin (1 click)', short: '📌', clicks: 1 },
  { id: 'table_callout', category: 'annotations', label: 'Table (1 click)', short: 'Tbl', clicks: 1 },
  { id: 'callout_box', category: 'annotations', label: 'Callout (2 clicks)', short: 'Cal', clicks: 2 },
  { id: 'flag_marker', category: 'annotations', label: 'Flag (1 click)', short: '⚑', clicks: 1 },
  { id: 'signpost', category: 'annotations', label: 'Signpost (1 click)', short: 'Sgn', clicks: 1 },
  { id: 'image_icon_embed', category: 'annotations', label: 'Image / Icon Embed (1 click)', short: 'Img', clicks: 1 },
];

export const TOOL_CATALOG_MAP = new Map<string, ToolCatalogEntry>(
  TOOL_CATALOG.map((entry) => [entry.id, entry]),
);

export function getToolEntry(id: string): ToolCatalogEntry | undefined {
  if (id === 'cursor') return TOOL_CATALOG_MAP.get('cursor_cross');
  return TOOL_CATALOG_MAP.get(id);
}

export function getToolsInCategory(catId: ToolCategoryId): ToolCatalogEntry[] {
  return TOOL_CATALOG.filter((t) => t.category === catId);
}

export function isCursorModeId(id: string): id is CursorModeId {
  return id.startsWith('cursor_');
}

export function categoryForTool(id: string): ToolCategoryId {
  return getToolEntry(id)?.category ?? 'cursors';
}
