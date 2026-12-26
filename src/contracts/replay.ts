import { z } from 'zod';
import { CandleRecordSchema, GapSegmentSchema, PriceBasisSchema, TimeframeSchema } from './marketData';

/**
 * Replay & Look-Ahead Firewall Contracts.
 * Every consumer in Replay mode MUST read through VisibleDataWindow (never DATA_LAYER directly).
 */

export const ReplayModeSchema = z.enum(['live', 'replay']);
export type ReplayMode = z.infer<typeof ReplayModeSchema>;

export const ReplayPlaybackStateSchema = z.enum(['idle', 'paused', 'playing', 'ended', 'halted_error']);
export type ReplayPlaybackState = z.infer<typeof ReplayPlaybackStateSchema>;

export const IntrabarConflictPolicySchema = z.enum([
  'worst_case_sl_first',
  'open_proximity_documented',
  'require_tick_data',
]);
export type IntrabarConflictPolicy = z.infer<typeof IntrabarConflictPolicySchema>;

export const ExecutionCostConfigSchema = z
  .object({
    /** Explicit spread in scaled integer price units (never silently assumed zero). */
    spread_points: z.number().int().nonnegative(),
    /** Explicit slippage in scaled integer price units per fill. */
    slippage_points: z.number().int().nonnegative(),
    /** Explicit round-trip or per-side fee label & basis points/flat amount. */
    commission_bps: z.number().nonnegative(),
    /** True ONLY when the user explicitly opted into a zero-cost gross simulation. */
    explicit_gross_no_cost_mode: z.boolean(),
    intrabar_conflict_policy: IntrabarConflictPolicySchema,
  })
  .strict();
export type ExecutionCostConfig = Readonly<z.infer<typeof ExecutionCostConfigSchema>>;

export const OrderBookAvailabilitySchema = z.enum(['tick_l2_attached', 'UNAVAILABLE']);
export type OrderBookAvailability = z.infer<typeof OrderBookAvailabilitySchema>;

/**
 * Clock-gated data window emitted strictly by REPLAY_ENGINE (or wrapped in live mode).
 * In replay mode, every candle MUST satisfy open_time_utc <= cursor_ts_utc.
 */
export const VisibleDataWindowSchema = z
  .object({
    mode: ReplayModeSchema,
    venue: z.string().min(1),
    symbol: z.string().min(1),
    timeframe: TimeframeSchema,
    price_basis: PriceBasisSchema,
    price_scale: z.number().int().min(0).max(12),
    /** Hard barrier timestamp in UTC ms. Null only in live mode. */
    cursor_ts_utc: z.number().int().nonnegative().nullable(),
    dataset_hash: z.string().min(1),
    candles: z.array(CandleRecordSchema),
    gaps: z.array(GapSegmentSchema),
    order_book_status: OrderBookAvailabilitySchema,
  })
  .strict()
  .superRefine((w, ctx) => {
    if (w.mode === 'replay') {
      if (w.cursor_ts_utc === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'cursor_ts_utc is mandatory when mode === "replay"',
          path: ['cursor_ts_utc'],
        });
        return;
      }
      for (let i = 0; i < w.candles.length; i++) {
        const candle = w.candles[i];
        if (candle && candle.open_time_utc > w.cursor_ts_utc) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `LOOKAHEAD_VIOLATION at index ${i}: candle open_time_utc (${candle.open_time_utc}) > cursor_ts_utc (${w.cursor_ts_utc})`,
            path: ['candles', i, 'open_time_utc'],
          });
          break;
        }
      }
    }
  });
export type VisibleDataWindow = Readonly<z.infer<typeof VisibleDataWindowSchema>>;

export const ReplaySessionStateSchema = z
  .object({
    session_id: z.string().min(1),
    state: ReplayPlaybackStateSchema,
    cursor_ts_utc: z.number().int().nonnegative(),
    range_start_utc: z.number().int().nonnegative(),
    range_end_utc: z.number().int().nonnegative(),
    speed_multiplier: z.number().positive(),
    ambiguous_bar_count: z.number().int().nonnegative(),
    replay_run_hash: z.string().min(1),
    error_message: z.string().nullable(),
  })
  .strict();
export type ReplaySessionState = Readonly<z.infer<typeof ReplaySessionStateSchema>>;
