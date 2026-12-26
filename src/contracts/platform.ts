import { z } from 'zod';
import { TimeframeSchema } from './marketData';

/** Contracts for DRAWING_TOOLS, INDICATOR_ENGINE, LAYOUT_MANAGER, ALERT_SYSTEM, PERSISTENCE, PERFORMANCE_GUARD. */

// --- DRAWING_TOOLS ---
export const DrawingKindSchema = z.enum([
  // Trend Lines & Channels
  'trendline',
  'ray',
  'info_line',
  'extended_line',
  'horizontal_line',
  'horizontal_ray',
  'vertical_line',
  'crossline',
  'parallel_channel',
  'regression_trend',
  'flat_top_bottom',
  'disjoint_channel',
  // Fibonacci, Gann & Pitchforks
  'fib_retracement',
  'fib_extension',
  'fib_channel',
  'fib_time_zone',
  'speed_fan',
  'speed_arcs',
  'gann_box',
  'gann_square',
  'gann_fan',
  'pitchfork',
  'schiff_pitchfork',
  'modified_schiff_pitchfork',
  'inside_pitchfork',
  // Patterns & Cycles
  'xabcd_pattern',
  'cypher_pattern',
  'head_and_shoulders',
  'abcd_pattern',
  'triangle_pattern',
  'three_drives',
  'elliott_impulse',
  'elliott_correction',
  'cyclic_lines',
  'time_cycles',
  'sine_line',
  // Forecasting & Measurement
  'long_position',
  'short_position',
  'position_forecast',
  'bars_pattern',
  'ghost_feed',
  'sector_tool',
  'price_date_measure',
  'price_range',
  'date_range',
  // Volume-Based Drawings
  'anchored_vwap',
  'fixed_volume_profile',
  'anchored_volume_profile',
  // Geometric Shapes
  'brush',
  'highlighter',
  'arrow_line',
  'arrow_marker',
  'rectangle',
  'rotated_rectangle',
  'path_tool',
  'circle',
  'ellipse',
  'polyline',
  'curve',
  'double_curve',
  'arc',
  // Annotation Tools
  'text_callout',
  'anchored_text',
  'note',
  'price_note',
  'pin_marker',
  'table_callout',
  'callout_box',
  'flag_marker',
  'signpost',
  'image_icon_embed',
]);
export type DrawingKind = z.infer<typeof DrawingKindSchema>;

/** Anchored strictly to market coordinates (UTC ms + scaled integer price) — NEVER pixel (x, y). */
export const CoordinateAnchorSchema = z
  .object({
    utc_ts: z.number().int().nonnegative(),
    scaled_price: z.number().int().safe(),
    price_scale: z.number().int().min(0).max(12),
  })
  .strict();
export type CoordinateAnchor = Readonly<z.infer<typeof CoordinateAnchorSchema>>;

export const DrawingObjectSchema = z
  .object({
    id: z.string().min(1),
    schema_version: z.literal(1),
    kind: DrawingKindSchema,
    venue: z.string().min(1),
    symbol: z.string().min(1),
    folder_id: z.string().nullable(),
    z_index: z.number().int(),
    locked: z.boolean(),
    visible: z.boolean(),
    sync_across_layout: z.boolean(),
    anchors: z.array(CoordinateAnchorSchema).min(1),
    style_json: z.string(),
    label: z.string().nullable(),
  })
  .strict();
export type DrawingObject = Readonly<z.infer<typeof DrawingObjectSchema>>;

// --- INDICATOR_ENGINE ---
export const RepaintRiskFlagSchema = z.enum([
  'none',
  'lookahead_on',
  'unconfirmed_htf_ref',
  'uses_varip',
  'repaint_risk_runtime',
]);
export type RepaintRiskFlag = z.infer<typeof RepaintRiskFlagSchema>;

export const IntegrityAuditReportSchema = z
  .object({
    indicator_id: z.string().min(1),
    is_clean: z.boolean(),
    flags: z.array(RepaintRiskFlagSchema),
    notes: z.array(z.string()),
    result_hash: z.string().min(1),
  })
  .strict();
export type IntegrityAuditReport = Readonly<z.infer<typeof IntegrityAuditReportSchema>>;

// --- LAYOUT_MANAGER ---
export const SyncChannelSchema = z.enum([
  'symbol',
  'timeframe',
  'crosshair',
  'time_range',
  'replay_clock',
]);
export type SyncChannel = z.infer<typeof SyncChannelSchema>;

export const SyncMessageSchema = z
  .object({
    channel: SyncChannelSchema,
    group_id: z.string().min(1),
    origin_pane_id: z.string().min(1),
    sync_seq: z.number().int().nonnegative(),
    payload_json: z.string(),
  })
  .strict();
export type SyncMessage = Readonly<z.infer<typeof SyncMessageSchema>>;

export const PaneConfigSchema = z
  .object({
    pane_id: z.string().min(1),
    venue: z.string().min(1),
    symbol: z.string().min(1),
    timeframe: TimeframeSchema,
    price_scale_mode: z.enum(['linear', 'log', 'percent']),
    sync_group_id: z.string().nullable(),
    replay_enabled: z.boolean(),
  })
  .strict();
export type PaneConfig = Readonly<z.infer<typeof PaneConfigSchema>>;

// --- ALERT_SYSTEM ---
export const AlertGuardStatusSchema = z.enum([
  'LIVE_TRIGGERED',
  'REPLAY_SIM_ALERT',
  'SUPPRESSED_STALE_FEED',
  'INDETERMINATE_DUE_TO_GAP',
]);
export type AlertGuardStatus = z.infer<typeof AlertGuardStatusSchema>;

export const AlertTriggerFrequencySchema = z.enum([
  'once',
  'once_per_bar',
  'once_per_bar_close',
  'every_tick',
]);
export type AlertTriggerFrequency = z.infer<typeof AlertTriggerFrequencySchema>;

export const AlertRuleSchema = z
  .object({
    id: z.string().min(1),
    venue: z.string().min(1),
    symbol: z.string().min(1),
    timeframe: TimeframeSchema,
    source_kind: z.enum(['price', 'indicator', 'drawing']),
    condition: z.enum(['cross_up', 'cross_down', 'cross_any', 'gt', 'lt']),
    threshold_scaled: z.number().int().safe(),
    price_scale: z.number().int().min(0).max(12),
    frequency: AlertTriggerFrequencySchema,
    enabled: z.boolean(),
    message: z.string().min(1),
  })
  .strict();
export type AlertRule = Readonly<z.infer<typeof AlertRuleSchema>>;

// --- WORKSPACE_PERSISTENCE ---
export const StorageHealthReportSchema = z
  .object({
    db_path: z.string().min(1),
    schema_version: z.number().int().nonnegative(),
    wal_mode_enabled: z.boolean(),
    foreign_keys_enabled: z.boolean(),
    integrity_check_ok: z.boolean(),
    integrity_detail: z.string(),
    quarantine_count: z.number().int().nonnegative(),
    backup_count: z.number().int().nonnegative(),
    last_backup_at_utc: z.number().int().nonnegative().nullable(),
  })
  .strict();
export type StorageHealthReport = Readonly<z.infer<typeof StorageHealthReportSchema>>;

// --- PERFORMANCE_GUARD ---
export const MemoryPressureLevelSchema = z.enum(['normal', 'elevated', 'critical']);
export type MemoryPressureLevel = z.infer<typeof MemoryPressureLevelSchema>;

export const FrameBudgetSchema = z
  .object({
    pane_id: z.string().min(1),
    is_visible: z.boolean(),
    is_focused: z.boolean(),
    target_fps: z.number().int().positive(),
    coalesce_ticks_ms: z.number().int().nonnegative(),
    pressure: MemoryPressureLevelSchema,
  })
  .strict();
export type FrameBudget = Readonly<z.infer<typeof FrameBudgetSchema>>;
