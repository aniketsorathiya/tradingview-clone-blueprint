import { z } from 'zod';

/**
 * Shared immutable market data contracts.
 * ZERO business logic lives here — only types, Zod validators, and pure invariant checks.
 * Mirrors crates/core_backend/src/contracts/market_data.rs field-for-field.
 */

export const PriceBasisSchema = z.enum(['last', 'bid', 'ask', 'mid']);
export type PriceBasis = z.infer<typeof PriceBasisSchema>;

export const VolumeStatusSchema = z.enum(['reported', 'zero_reported', 'missing']);
export type VolumeStatus = z.infer<typeof VolumeStatusSchema>;

export const QualityFlagSchema = z.enum([
  'verified',
  'unverified_import',
  'partial_bar',
  'out_of_order_flagged',
  'late_revision',
]);
export type QualityFlag = z.infer<typeof QualityFlagSchema>;

export const TimeframeSchema = z.enum([
  '1s',
  '1m',
  '3m',
  '5m',
  '15m',
  '30m',
  '1h',
  '2h',
  '4h',
  '1d',
  '1w',
  '1M',
]);
export type Timeframe = z.infer<typeof TimeframeSchema>;

/** Fixed-scale integer price representation (e.g., XAUUSD scale=3 -> 2650125 means 2650.125). */
export const ScaledIntSchema = z.number().int().safe();
export type ScaledInt = number;

export const CandleRecordSchema = z
  .object({
    venue: z.string().min(1),
    symbol: z.string().min(1),
    timeframe: TimeframeSchema,
    derived_from: TimeframeSchema.optional(),
    open_time_utc: z.number().int().nonnegative(),
    close_time_utc: z.number().int().positive(),
    price_basis: PriceBasisSchema,
    price_scale: z.number().int().min(0).max(12),
    open: ScaledIntSchema,
    high: ScaledIntSchema,
    low: ScaledIntSchema,
    close: ScaledIntSchema,
    volume: z.number().int().nonnegative().nullable(),
    volume_status: VolumeStatusSchema,
    is_closed: z.boolean(),
    quality_flag: QualityFlagSchema,
    source_batch_id: z.string().min(1),
    ingested_at_utc: z.number().int().nonnegative(),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (c.close_time_utc <= c.open_time_utc) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `close_time_utc (${c.close_time_utc}) must be strictly greater than open_time_utc (${c.open_time_utc})`,
        path: ['close_time_utc'],
      });
    }
    if (c.low > Math.min(c.open, c.close)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `OHLC invariant violated: low (${c.low}) > min(open, close) (${Math.min(c.open, c.close)})`,
        path: ['low'],
      });
    }
    if (c.high < Math.max(c.open, c.close)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `OHLC invariant violated: high (${c.high}) < max(open, close) (${Math.max(c.open, c.close)})`,
        path: ['high'],
      });
    }
    if (c.volume_status === 'missing' && c.volume !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'volume must be null when volume_status is "missing" (never default to 0)',
        path: ['volume'],
      });
    }
    if (c.volume_status !== 'missing' && c.volume === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `volume cannot be null when volume_status is "${c.volume_status}"`,
        path: ['volume'],
      });
    }
    if (c.volume_status === 'zero_reported' && c.volume !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'volume must equal 0 when volume_status is "zero_reported"',
        path: ['volume'],
      });
    }
  });

export type CandleRecord = Readonly<z.infer<typeof CandleRecordSchema>>;

export const GapKindSchema = z.enum(['EXPECTED_CLOSED_SESSION', 'MISSING_DATA_GAP']);
export type GapKind = z.infer<typeof GapKindSchema>;

export const GapSegmentSchema = z
  .object({
    kind: GapKindSchema,
    venue: z.string().min(1),
    symbol: z.string().min(1),
    timeframe: TimeframeSchema,
    start_utc: z.number().int().nonnegative(),
    end_utc: z.number().int().positive(),
    missing_bar_count: z.number().int().positive(),
    reason: z.string().min(1),
  })
  .strict();
export type GapSegment = Readonly<z.infer<typeof GapSegmentSchema>>;

export const FeedStateSchema = z.enum(['live', 'stale', 'disconnected', 'offline', 'replay']);
export type FeedState = z.infer<typeof FeedStateSchema>;

export const FeedHealthStatusSchema = z
  .object({
    venue: z.string().min(1),
    symbol: z.string().min(1),
    state: FeedStateSchema,
    last_message_at_utc: z.number().int().nonnegative().nullable(),
    stale_threshold_ms: z.number().int().positive(),
    age_ms: z.number().int().nonnegative().nullable(),
    detail: z.string().optional(),
  })
  .strict();
export type FeedHealthStatus = Readonly<z.infer<typeof FeedHealthStatusSchema>>;

export const MarketClassSchema = z.enum(['crypto_24_7', 'forex_session', 'spot_metal_session']);
export type MarketClass = z.infer<typeof MarketClassSchema>;

export const CalendarSpecSchema = z
  .object({
    id: z.string().min(1),
    market_class: MarketClassSchema,
    timezone: z.string().min(1), // e.g., 'UTC' for crypto, 'America/New_York' for FX/XAUUSD
    daily_rollover_hour: z.number().int().min(0).max(23), // e.g., 0 UTC for crypto, 17 NY for XAUUSD
    daily_rollover_minute: z.number().int().min(0).max(59),
    weekly_open_day: z.number().int().min(0).max(6).nullable(), // null for 24/7
    weekly_open_minute_of_day: z.number().int().min(0).max(1439).nullable(),
    weekly_close_day: z.number().int().min(0).max(6).nullable(),
    weekly_close_minute_of_day: z.number().int().min(0).max(1439).nullable(),
    holiday_dates_iso: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  })
  .strict();
export type CalendarSpec = Readonly<z.infer<typeof CalendarSpecSchema>>;

export const CandleSeriesSchema = z
  .object({
    venue: z.string().min(1),
    symbol: z.string().min(1),
    timeframe: TimeframeSchema,
    price_basis: PriceBasisSchema,
    price_scale: z.number().int().min(0).max(12),
    dataset_hash: z.string().min(1),
    candles: z.array(CandleRecordSchema),
    gaps: z.array(GapSegmentSchema),
  })
  .strict();
export type CandleSeries = Readonly<z.infer<typeof CandleSeriesSchema>>;

/** Pure formatting helper: converts scaled integer to exact decimal string without float drift. */
export function formatScaledPrice(scaled: ScaledInt, scale: number): string {
  if (!Number.isSafeInteger(scaled)) {
    throw new Error(`Expected safe integer scaled price, received ${String(scaled)}`);
  }
  if (!Number.isInteger(scale) || scale < 0 || scale > 12) {
    throw new Error(`Expected price scale in [0, 12], received ${String(scale)}`);
  }
  const negative = scaled < 0;
  const digits = Math.abs(scaled).toString();
  if (scale === 0) {
    return `${negative ? '-' : ''}${digits}`;
  }
  const padded = digits.padStart(scale + 1, '0');
  const intPart = padded.slice(0, padded.length - scale);
  const fracPart = padded.slice(padded.length - scale);
  return `${negative ? '-' : ''}${intPart}.${fracPart}`;
}
