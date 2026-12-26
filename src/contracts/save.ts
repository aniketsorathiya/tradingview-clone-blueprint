import { z } from 'zod';

/**
 * Mirrors crates/core_backend/src/persistence/workspace_save.rs field-for-field.
 * Guarantees Ctrl+S / Cmd+S saves ALL workspace data AND full Replay session state atomically.
 */

export const SaveTriggerSchema = z.enum(['manual_ctrl_s', 'auto_save', 'pre_close']);
export type SaveTrigger = z.infer<typeof SaveTriggerSchema>;

export const ReplayBookmarkSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    cursor_ts_utc: z.number().int().nonnegative(),
    note: z.string(),
  })
  .strict();
export type ReplayBookmark = Readonly<z.infer<typeof ReplayBookmarkSchema>>;

export const ReplayTradeSchema = z
  .object({
    id: z.string().min(1),
    seq: z.number().int().positive(),
    side: z.enum(['long', 'short', 'close_long', 'close_short']),
    qty_scaled: z.number().int().positive(),
    qty_scale: z.number().int().min(0).max(12),
    price_scaled: z.number().int().safe(),
    price_scale: z.number().int().min(0).max(12),
    spread_points: z.number().int().nonnegative(),
    slippage_points: z.number().int().nonnegative(),
    fee_bps: z.number().nonnegative(),
    is_ambiguous_intrabar: z.boolean(),
    executed_at_utc: z.number().int().nonnegative(),
    note: z.string(),
  })
  .strict();
export type ReplayTrade = Readonly<z.infer<typeof ReplayTradeSchema>>;

export const ReplaySessionCheckpointSchema = z
  .object({
    session_id: z.string().min(1),
    venue: z.string().min(1),
    symbol: z.string().min(1),
    timeframe: z.string().min(1),
    price_basis: z.string().min(1),
    state: z.string().min(1),
    cursor_ts_utc: z.number().int().nonnegative(),
    range_start_utc: z.number().int().nonnegative(),
    range_end_utc: z.number().int().nonnegative(),
    speed_multiplier: z.number().positive(),
    ambiguous_bar_count: z.number().int().nonnegative(),
    execution_cost_json: z.string(),
    replay_run_hash: z.string().min(1),
    error_message: z.string().nullable(),
    bookmarks: z.array(ReplayBookmarkSchema),
    trades: z.array(ReplayTradeSchema),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.cursor_ts_utc < s.range_start_utc || s.cursor_ts_utc > s.range_end_utc) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Replay cursor_ts_utc (${s.cursor_ts_utc}) is outside [${s.range_start_utc}, ${s.range_end_utc}]`,
        path: ['cursor_ts_utc'],
      });
    }
  });
export type ReplaySessionCheckpoint = Readonly<z.infer<typeof ReplaySessionCheckpointSchema>>;

export const SaveAllRequestSchema = z
  .object({
    save_id: z.string().min(1),
    trigger: SaveTriggerSchema,
    workspace: z
      .object({
        id: z.string().min(1),
        name: z.string().min(1),
        layout_json: z.string(),
        schema_version: z.number().int().positive(),
      })
      .strict(),
    drawings: z.array(z.record(z.unknown())),
    watchlists: z.array(z.record(z.unknown())),
    scripts: z.array(z.record(z.unknown())),
    alert_rules: z.array(z.record(z.unknown())),
    replay_sessions: z.array(ReplaySessionCheckpointSchema),
    settings: z.array(
      z
        .object({
          key: z.string().min(1),
          value_json: z.string(),
        })
        .strict(),
    ),
  })
  .strict();
export type SaveAllRequest = Readonly<z.infer<typeof SaveAllRequestSchema>>;

export const SaveAllReceiptSchema = z
  .object({
    save_id: z.string().min(1),
    trigger: SaveTriggerSchema,
    workspace_id: z.string().min(1),
    saved_at_utc: z.number().int().nonnegative(),
    workspaces_saved: z.number().int().nonnegative(),
    drawings_saved: z.number().int().nonnegative(),
    watchlists_saved: z.number().int().nonnegative(),
    scripts_saved: z.number().int().nonnegative(),
    alerts_saved: z.number().int().nonnegative(),
    replay_sessions_saved: z.number().int().nonnegative(),
    replay_bookmarks_saved: z.number().int().nonnegative(),
    replay_trades_saved: z.number().int().nonnegative(),
    settings_saved: z.number().int().nonnegative(),
    backup_path: z.string().nullable(),
  })
  .strict();
export type SaveAllReceipt = Readonly<z.infer<typeof SaveAllReceiptSchema>>;
