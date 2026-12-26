import { describe, expect, it } from 'vitest';
import {
  AlertRuleSchema,
  CalendarSpecSchema,
  CandleRecordSchema,
  DrawingObjectSchema,
  ExecutionCostConfigSchema,
  GapSegmentSchema,
  VisibleDataWindowSchema,
  formatScaledPrice,
} from '../index';

const BASE_CANDLE = {
  venue: 'binance_spot',
  symbol: 'BTCUSDT',
  timeframe: '1m' as const,
  open_time_utc: 1_700_000_040_000,
  close_time_utc: 1_700_000_100_000,
  price_basis: 'last' as const,
  price_scale: 2,
  open: 3_500_000, // 35000.00
  high: 3_505_000,
  low: 3_498_000,
  close: 3_502_500,
  volume: 12_345,
  volume_status: 'reported' as const,
  is_closed: true,
  quality_flag: 'verified' as const,
  source_batch_id: 'sha256:abc123',
  ingested_at_utc: 1_700_000_101_000,
};

describe('CandleRecordSchema invariants', () => {
  it('accepts a valid candle with provenance and exact scaled integers', () => {
    const parsed = CandleRecordSchema.parse(BASE_CANDLE);
    expect(parsed.venue).toBe('binance_spot');
    expect(formatScaledPrice(parsed.close, parsed.price_scale)).toBe('35025.00');
  });

  it('rejects OHLC violation where high < max(open, close)', () => {
    const result = CandleRecordSchema.safeParse({
      ...BASE_CANDLE,
      high: 3_501_000, // lower than close 3_502_500
    });
    expect(result.success).toBe(false);
  });

  it('rejects OHLC violation where low > min(open, close)', () => {
    const result = CandleRecordSchema.safeParse({
      ...BASE_CANDLE,
      low: 3_501_000, // higher than open 3_500_000
    });
    expect(result.success).toBe(false);
  });

  it('rejects missing volume silently defaulted to zero', () => {
    const result = CandleRecordSchema.safeParse({
      ...BASE_CANDLE,
      volume: 0,
      volume_status: 'missing',
    });
    expect(result.success).toBe(false);
  });

  it('accepts missing volume only when explicitly null', () => {
    const result = CandleRecordSchema.safeParse({
      ...BASE_CANDLE,
      volume: null,
      volume_status: 'missing',
    });
    expect(result.success).toBe(true);
  });

  it('rejects close_time_utc <= open_time_utc', () => {
    const result = CandleRecordSchema.safeParse({
      ...BASE_CANDLE,
      close_time_utc: BASE_CANDLE.open_time_utc,
    });
    expect(result.success).toBe(false);
  });

  it('rejects unverified extra properties (strict schema)', () => {
    const result = CandleRecordSchema.safeParse({
      ...BASE_CANDLE,
      invented_field: true,
    });
    expect(result.success).toBe(false);
  });
});

describe('formatScaledPrice exact decimal arithmetic', () => {
  it('formats Gold (scale 3) and FX (scale 5) without floating-point drift', () => {
    expect(formatScaledPrice(2_650_125, 3)).toBe('2650.125');
    expect(formatScaledPrice(108_542, 5)).toBe('1.08542');
    expect(formatScaledPrice(5, 3)).toBe('0.005');
    expect(formatScaledPrice(-250, 2)).toBe('-2.50');
    expect(formatScaledPrice(42, 0)).toBe('42');
  });
});

describe('VisibleDataWindow look-ahead firewall', () => {
  it('accepts replay window where all candles satisfy open_time_utc <= cursor_ts_utc', () => {
    const res = VisibleDataWindowSchema.safeParse({
      mode: 'replay',
      venue: 'binance_spot',
      symbol: 'BTCUSDT',
      timeframe: '1m',
      price_basis: 'last',
      price_scale: 2,
      cursor_ts_utc: BASE_CANDLE.open_time_utc,
      dataset_hash: 'sha256:dataset',
      candles: [BASE_CANDLE],
      gaps: [],
      order_book_status: 'UNAVAILABLE',
    });
    expect(res.success).toBe(true);
  });

  it('rejects LOOKAHEAD_VIOLATION if any future candle leaks past cursor_ts_utc', () => {
    const futureCandle = {
      ...BASE_CANDLE,
      open_time_utc: BASE_CANDLE.open_time_utc + 60_000,
      close_time_utc: BASE_CANDLE.close_time_utc + 60_000,
    };
    const res = VisibleDataWindowSchema.safeParse({
      mode: 'replay',
      venue: 'binance_spot',
      symbol: 'BTCUSDT',
      timeframe: '1m',
      price_basis: 'last',
      price_scale: 2,
      cursor_ts_utc: BASE_CANDLE.open_time_utc,
      dataset_hash: 'sha256:dataset',
      candles: [BASE_CANDLE, futureCandle],
      gaps: [],
      order_book_status: 'UNAVAILABLE',
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues[0]?.message).toContain('LOOKAHEAD_VIOLATION');
    }
  });

  it('rejects replay window without explicit cursor_ts_utc', () => {
    const res = VisibleDataWindowSchema.safeParse({
      mode: 'replay',
      venue: 'binance_spot',
      symbol: 'BTCUSDT',
      timeframe: '1m',
      price_basis: 'last',
      price_scale: 2,
      cursor_ts_utc: null,
      dataset_hash: 'sha256:dataset',
      candles: [],
      gaps: [],
      order_book_status: 'UNAVAILABLE',
    });
    expect(res.success).toBe(false);
  });
});

describe('Gap, Calendar, Drawing, ExecutionCost, and Alert contracts', () => {
  it('distinguishes expected session closure from missing data gap', () => {
    expect(
      GapSegmentSchema.parse({
        kind: 'EXPECTED_CLOSED_SESSION',
        venue: 'dukascopy',
        symbol: 'XAUUSD',
        timeframe: '1m',
        start_utc: 1_700_000_000_000,
        end_utc: 1_700_172_800_000,
        missing_bar_count: 2880,
        reason: 'Weekend market closure (NY 17:00 Fri -> Sun)',
      }).kind,
    ).toBe('EXPECTED_CLOSED_SESSION');
  });

  it('validates XAUUSD NY rollover CalendarSpec', () => {
    const cal = CalendarSpecSchema.parse({
      id: 'xauusd_ny_1700',
      market_class: 'spot_metal_session',
      timezone: 'America/New_York',
      daily_rollover_hour: 17,
      daily_rollover_minute: 0,
      weekly_open_day: 0,
      weekly_open_minute_of_day: 18 * 60,
      weekly_close_day: 5,
      weekly_close_minute_of_day: 17 * 60,
      holiday_dates_iso: ['2026-12-25'],
    });
    expect(cal.daily_rollover_hour).toBe(17);
  });

  it('enforces market-coordinate anchors (utc_ts + scaled_price) on drawings', () => {
    const d = DrawingObjectSchema.parse({
      id: 'draw_1',
      schema_version: 1,
      kind: 'trendline',
      venue: 'dukascopy',
      symbol: 'XAUUSD',
      folder_id: null,
      z_index: 1,
      locked: true,
      visible: true,
      sync_across_layout: false,
      anchors: [
        { utc_ts: 1_700_000_040_000, scaled_price: 2_650_100, price_scale: 3 },
        { utc_ts: 1_700_000_640_000, scaled_price: 2_655_500, price_scale: 3 },
      ],
      style_json: '{"color":"#2962ff","width":2}',
      label: 'London breakout trend',
    });
    expect(d.locked).toBe(true);
  });

  it('requires explicit ExecutionCostConfig and AlertRule fields', () => {
    expect(
      ExecutionCostConfigSchema.parse({
        spread_points: 20,
        slippage_points: 5,
        commission_bps: 0.5,
        explicit_gross_no_cost_mode: false,
        intrabar_conflict_policy: 'worst_case_sl_first',
      }).intrabar_conflict_policy,
    ).toBe('worst_case_sl_first');

    expect(
      AlertRuleSchema.parse({
        id: 'alert_1',
        venue: 'dukascopy',
        symbol: 'XAUUSD',
        timeframe: '15m',
        source_kind: 'price',
        condition: 'cross_up',
        threshold_scaled: 2_700_000,
        price_scale: 3,
        frequency: 'once_per_bar',
        enabled: true,
        message: 'Gold crossed 2700.000',
      }).frequency,
    ).toBe('once_per_bar');
  });
});
