import { describe, expect, it } from 'vitest';
import {
  CRYPTO_24_7_CALENDAR,
  FX_GOLD_NY_1700_CALENDAR,
  aggregateCandles,
  detectDecimalScale,
  detectGaps,
  detectVolumeScale,
  parseOhlcvCsv,
} from '../marketDataEngine';

describe('TS marketDataEngine parity', () => {
  it('detects weekend close vs real missing bar in Gold (XAUUSD)', () => {
    const fri = Date.UTC(2026, 11, 18, 21, 0); // Fri 16:00 NY EST
    const sun = Date.UTC(2026, 11, 20, 22, 0); // Sun 17:00 NY EST
    const mon10 = Date.UTC(2026, 11, 21, 10, 0);
    const mon12 = Date.UTC(2026, 11, 21, 12, 0);
    const csv = `time,open,high,low,close,volume
${fri},2650.000,2651.000,2649.000,2650.500,10
${sun},2650.600,2652.000,2650.000,2651.500,12
${mon10},2655.000,2656.000,2654.000,2655.500,8
${mon12},2655.600,2657.000,2655.000,2656.200,9`;

    const res = parseOhlcvCsv(csv, {
      venue: 'dukascopy',
      symbol: 'XAUUSD',
      timeframe: '1h',
      priceBasis: 'bid',
      priceScale: 3,
      volumeScale: 0,
      calendar: FX_GOLD_NY_1700_CALENDAR,
    });
    expect(res.candles).toHaveLength(4);
    expect(res.gaps[0]?.kind).toBe('EXPECTED_CLOSED_SESSION');
    expect(res.gaps[2]?.kind).toBe('MISSING_DATA_GAP');
    expect(res.gaps[2]?.missing_bar_count).toBe(1);
  });

  it('counts non-adjacent duplicates accurately and aggregates partial_bar', () => {
    const t0 = Date.UTC(2026, 11, 22, 10, 0);
    const csv = `time,open,high,low,close,volume
${t0},100.00,101.00,99.00,100.50,10
${t0 + 900_000},100.50,103.00,100.00,102.00,20
${t0},100.00,101.00,99.00,100.50,5
${t0 + 1_800_000},102.00,102.50,98.00,101.00,`;

    const res = parseOhlcvCsv(csv, {
      venue: 'binance_spot',
      symbol: 'BTCUSDT',
      timeframe: '15m',
      priceBasis: 'last',
      priceScale: 2,
      volumeScale: 0,
      calendar: CRYPTO_24_7_CALENDAR,
    });
    expect(res.duplicateCount).toBe(1);
    expect(res.rejectedRows).toHaveLength(1);
    expect(res.candles).toHaveLength(3);
    expect(res.candles[2]?.volume).toBeNull();
    expect(detectGaps(res.candles, CRYPTO_24_7_CALENDAR)).toHaveLength(0);

    const h1 = aggregateCandles(res.candles, '1h', CRYPTO_24_7_CALENDAR);
    expect(h1).toHaveLength(1);
    expect(h1[0]?.quality_flag).toBe('partial_bar');
    expect(h1[0]?.volume_status).toBe('missing');
    expect(h1[0]?.volume).toBeNull();
  });

  it('parses semicolon-delimited quoted CSV and auto-detects decimal scale', () => {
    const csv = `"time";"open";"high";"low";"close";"volume"
"2026-12-22T10:00:00Z";"2650.1234";"2651.5000";"2649.8000";"2650.9000";"42"`;
    const scale = detectDecimalScale(csv);
    expect(scale).toBe(4);
    const res = parseOhlcvCsv(csv, {
      venue: 'dukascopy',
      symbol: 'XAUUSD',
      timeframe: '15m',
      priceBasis: 'bid',
      priceScale: scale,
      volumeScale: 0,
      calendar: FX_GOLD_NY_1700_CALENDAR,
    });
    expect(res.candles).toHaveLength(1);
    expect(res.candles[0]?.open).toBe(26_501_234);
  });

  it('parses native Dukascopy DD.MM.YYYY GMT CSV and builds 0-indexed month URLs', async () => {
    const { buildDukascopyCandleUrl, dukascopyScaleForSymbol } = await import('../dukascopy');
    expect(dukascopyScaleForSymbol('EURUSD')).toBe(5);
    expect(dukascopyScaleForSymbol('XAUUSD')).toBe(3);
    expect(buildDukascopyCandleUrl('XAUUSD', '2026-12-21', 'BID')).toBe(
      'https://datafeed.dukascopy.com/datafeed/XAUUSD/2026/11/21/BID_candles_min_1.bi5',
    );
    const dukaCsv = `Gmt time,Open,High,Low,Close,Volume
21.12.2026 10:00:00.000 GMT,1.08500,1.08580,1.08490,1.08560,120
21.12.2026 10:15:00.000 GMT,1.08560,1.08610,1.08540,1.08595,95`;
    const parsed = parseOhlcvCsv(dukaCsv, {
      venue: 'dukascopy',
      symbol: 'EURUSD',
      timeframe: '15m',
      priceBasis: 'bid',
      priceScale: 5,
      volumeScale: 0,
      calendar: FX_GOLD_NY_1700_CALENDAR,
    });
    expect(parsed.candles).toHaveLength(2);
    expect(parsed.rejectedRows).toHaveLength(0);
    expect(parsed.candles[0]?.open).toBe(108_500);
    expect(parsed.candles[1]?.close).toBe(108_595);

    const realShape = `time,open,high,low,close,volume\n2026-12-21T00:00:00Z,3673.985,3674.775,3670.889,3671.015,0.14`;
    const vScale = detectVolumeScale(realShape);
    expect(vScale).toBe(2);
    const parsedReal = parseOhlcvCsv(realShape, {
      venue: 'dukascopy',
      symbol: 'XAUUSD',
      timeframe: '1m',
      priceBasis: 'bid',
      priceScale: 3,
      volumeScale: vScale,
      calendar: FX_GOLD_NY_1700_CALENDAR,
    });
    expect(parsedReal.candles).toHaveLength(1);
    expect(parsedReal.candles[0]?.volume).toBe(14);
  });
});
