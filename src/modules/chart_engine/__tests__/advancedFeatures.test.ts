import { describe, expect, it } from 'vitest';
import type { CandleRecord, ExecutionCostConfig } from '../../../contracts';
import { buildHeikinAshi, buildRenko } from '../barTransforms';
import { findUpcomingHighImpactNews, parseNewsEventsCsv } from '../newsEvents';
import { computeKeyLevels, computeSessionBands, computeSmc, computeVolumeProfile } from '../overlaysEngine';
import { calculateRiskSizing, evaluateReplayPaperOrders } from '../../replay_engine/replayOrderEngine';
import { optimizePineStrategy, patchFastSlow } from '../../indicator_engine/pineOptimizer';
import { getAxisHitZone, panPriceBounds, zoomBarSpacing, zoomPriceBounds, type PlotRect } from '../scales';
import type { PaperOrder } from '../../shortcuts/ShortcutsUI';

function makeBar(
  idx: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume: number | null = 100,
  volumeStatus: CandleRecord['volume_status'] = volume !== null ? 'reported' : 'missing',
  baseUtc = Date.UTC(2026, 5, 1, 0, 0, 0),
  stepMs = 3_600_000,
): CandleRecord {
  const open_time_utc = baseUtc + idx * stepMs;
  return {
    symbol: 'BTCUSDT',
    venue: 'binance_spot',
    timeframe: '1h',
    open_time_utc,
    close_time_utc: open_time_utc + stepMs,
    open,
    high,
    low,
    close,
    price_scale: 2,
    volume,
    volume_status: volumeStatus,
    is_closed: true,
    quality_flag: 'verified',
    price_basis: 'last',
    source_batch_id: 'test_batch',
    ingested_at_utc: open_time_utc + stepMs,
  };
}

const DEFAULT_COSTS: ExecutionCostConfig = {
  spread_points: 5,
  slippage_points: 5,
  commission_bps: 4,
  explicit_gross_no_cost_mode: false,
  intrabar_conflict_policy: 'worst_case_sl_first',
};

describe('overlaysEngine (Sessions, Killzones, Key Levels, Volume Profile, SMC)', () => {
  it('detects DST-aware Asian, London, NY sessions and Killzones', () => {
    // 48 hourly bars across June 1-2, 2026 (DST active in London & New York)
    const bars = Array.from({ length: 48 }, (_, i) => makeBar(i, 10000, 10100, 9900, 10050));
    const bands = computeSessionBands(bars, 0, bars.length, true, true);
    const labels = new Set(bands.map((b) => b.label));
    expect(labels.has('Asian')).toBe(true);
    expect(labels.has('London')).toBe(true);
    expect(labels.has('NY')).toBe(true);
    expect(labels.has('LDN KZ')).toBe(true);
    expect(labels.has('NY KZ')).toBe(true);
  });

  it('computes PDH/PDL, PWH/PWL, and ORB levels accurately', () => {
    // Build bars spanning previous week (May 25, 2026), yesterday (May 31), and today (June 1)
    const bars: CandleRecord[] = [
      makeBar(0, 100, 150, 90, 120, 50, 'reported', Date.UTC(2026, 4, 25, 10, 0)),
      makeBar(1, 120, 160, 80, 110, 50, 'reported', Date.UTC(2026, 4, 31, 10, 0)),
      makeBar(2, 110, 140, 105, 130, 50, 'reported', Date.UTC(2026, 5, 1, 0, 0)),
      makeBar(3, 130, 145, 115, 135, 50, 'reported', Date.UTC(2026, 5, 1, 2, 0)),
    ];
    const levels = computeKeyLevels(bars, { pdhPdl: true, pwhPwl: true, orb: true, orbMinutes: 60 });
    const byLabel = new Map(levels.map((l) => [l.label, l.priceScaled]));
    expect(byLabel.get('PDH')).toBe(160);
    expect(byLabel.get('PDL')).toBe(80);
    expect(byLabel.get('PWH')).toBe(160);
    expect(byLabel.get('PWL')).toBe(80);
    expect(byLabel.get('ORB 60m H')).toBe(140);
    expect(byLabel.get('ORB 60m L')).toBe(105);
  });

  it('refuses to invent Volume Profile when volume is missing', () => {
    const bars = [
      makeBar(0, 100, 110, 90, 105, null, 'missing'),
      makeBar(1, 105, 120, 95, 115, null, 'missing'),
    ];
    const vp = computeVolumeProfile(bars, 0, bars.length);
    expect(vp.available).toBe(false);
    expect(vp.bins).toHaveLength(0);
    expect(vp.reason).toContain('no reported volume');
  });

  it('computes POC/VAH/VAL strictly from reported volume', () => {
    const bars = [
      makeBar(0, 100, 110, 100, 105, 10, 'reported'),
      makeBar(1, 145, 155, 145, 150, 900, 'reported'), // dominant volume node
      makeBar(2, 190, 200, 190, 195, 10, 'reported'),
    ];
    const vp = computeVolumeProfile(bars, 0, bars.length, 10);
    expect(vp.available).toBe(true);
    expect(vp.pocPrice).toBeGreaterThanOrEqual(140);
    expect(vp.pocPrice).toBeLessThanOrEqual(160);
    expect(vp.vahPrice).toBeGreaterThanOrEqual(vp.pocPrice);
    expect(vp.valPrice).toBeLessThanOrEqual(vp.pocPrice);
  });

  it('computes confirmed non-repainting SMC swings, BOS/CHoCH, FVG, and Order Blocks', () => {
    // Craft a clear peak, trough, FVG, and breakout above prior swing high
    const closes = [100, 105, 112, 125, 118, 110, 102, 95, 103, 115, 130, 142, 150, 148, 145];
    const bars = closes.map((c, i) => {
      const o = i === 0 ? 98 : closes[i - 1]!;
      const hi = Math.max(o, c) + (i === 3 ? 6 : 1);
      const lo = Math.min(o, c) - (i === 7 ? 6 : 1);
      return makeBar(i, o, hi, lo, c, 100, 'reported');
    });
    // Force a clean bullish FVG around bar 10 (bar 10 low > bar 8 high)
    bars[8] = makeBar(8, 100, 106, 98, 104);
    bars[9] = makeBar(9, 105, 122, 105, 120);
    bars[10] = makeBar(10, 120, 138, 118, 135);

    const smc = computeSmc(bars, 2);
    expect(smc.swings.length).toBeGreaterThanOrEqual(2);
    expect(smc.fvgs.some((z) => z.kind === 'FVG_BULL')).toBe(true);
    // Swing indices strictly respect pivotLen confirmation cutoff
    for (const sw of smc.swings) {
      expect(sw.idx).toBeGreaterThanOrEqual(2);
      expect(sw.idx).toBeLessThan(bars.length - 2);
    }
    expect(smc.breaks.length).toBeGreaterThanOrEqual(1);
  });
});

describe('barTransforms (Heikin-Ashi & Renko)', () => {
  it('builds deterministic Heikin-Ashi candles without mutating source bars', () => {
    const src = [makeBar(0, 100, 120, 90, 110), makeBar(1, 110, 130, 105, 125)];
    const ha = buildHeikinAshi(src);
    expect(ha).toHaveLength(2);
    expect(ha[0]!.close).toBe(105);
    expect(ha[0]!.open).toBe(105);
    expect(ha[1]!.open).toBe(105);
    expect(ha[1]!.close).toBe(Math.round((110 + 130 + 105 + 125) / 4));
    expect(src[0]!.close).toBe(110); // untouched raw bar
  });

  it('builds Renko bricks with custom and auto brick sizes', () => {
    const src = [
      makeBar(0, 100, 105, 95, 100),
      makeBar(1, 100, 135, 98, 132), // +32 move => 3 bricks of 10
      makeBar(2, 132, 133, 108, 110), // from anchor 130 down to 110 => 2 bricks of 10
    ];
    const custom = buildRenko(src, 10);
    expect(custom.brickScaled).toBe(10);
    expect(custom.bars).toHaveLength(5);
    expect(custom.bars[0]!.close).toBe(110);
    expect(custom.bars[2]!.close).toBe(130);
    expect(custom.bars[4]!.close).toBe(110);

    const auto = buildRenko(src, 0);
    expect(auto.brickScaled).toBeGreaterThan(0);
  });
});

describe('newsEvents (CSV parser & Replay high-impact auto-pause)', () => {
  it('parses valid rows, rejects malformed rows, and detects upcoming high-impact window', () => {
    const csv = [
      'timestamp_utc,title,currency,impact',
      '2026-06-01T12:30:00Z,Non-Farm Payrolls,USD,high',
      'bad-date,Broken Row,USD,high',
      '2026-06-01T14:00:00Z,PMI Flash,EUR,medium',
    ].join('\n');
    const parsed = parseNewsEventsCsv(csv);
    expect(parsed.events).toHaveLength(2);
    expect(parsed.rejectedCount).toBe(1);
    expect(parsed.events[0]!.title).toBe('Non-Farm Payrolls');

    const nfpTs = Date.UTC(2026, 5, 1, 12, 30, 0);
    const hit = findUpcomingHighImpactNews(parsed.events, nfpTs - 12 * 60_000, nfpTs - 5 * 60_000, 10);
    expect(hit?.title).toBe('Non-Farm Payrolls');
    const miss = findUpcomingHighImpactNews(parsed.events, nfpTs - 20 * 60_000, nfpTs - 12 * 60_000, 10);
    expect(miss).toBeNull();
  });
});

describe('replayOrderEngine (Risk sizing & worst-case SL-first OCO)', () => {
  it('calculates exact risk-based position size and net R:R after costs', () => {
    const res = calculateRiskSizing({
      accountBalance: 10_000,
      riskPercent: 1, // $100 risk
      leverage: 10,
      entryScaled: 10000, // $100.00
      slScaled: 9800, // $98.00 ($2.00 stop => 50 qty)
      tpScaled: 10600, // $106.00 ($6.00 target => 3R gross)
      priceScale: 2,
      costs: DEFAULT_COSTS,
    });
    expect(res.riskAmountUsd).toBe(100);
    expect(res.stopDistancePrice).toBe(2);
    expect(res.qty).toBe(50);
    expect(res.notionalUsd).toBe(5000);
    expect(res.marginRequiredUsd).toBe(500);
    expect(res.netRrAfterCosts).not.toBeNull();
    expect(res.netRrAfterCosts!).toBeLessThan(3); // costs strictly reduce net R:R
  });

  it('fills working limit orders and resolves same-bar SL+TP touch as worst-case SL-first', () => {
    const workingLimit: PaperOrder = {
      id: 'o1',
      symbol: 'BTCUSDT',
      side: 'buy',
      type: 'limit',
      qty: 2,
      priceScaled: 10000,
      slScaled: 9800,
      tpScaled: 10500,
      status: 'working',
      createdAtUtc: 1000,
    };
    const fillBar = makeBar(0, 10100, 10150, 9990, 10080);
    const step1 = evaluateReplayPaperOrders([workingLimit], fillBar, DEFAULT_COSTS);
    expect(step1.nextOrders).toHaveLength(1);
    expect(step1.nextOrders[0]!.status).toBe('filled');
    expect(step1.nextOrders[0]!.priceScaled).toBe(10010); // +10 pts spread/slippage
    expect(step1.newlyClosed).toHaveLength(0);

    // Next bar spikes through BOTH SL (9800) and TP (10500) -> MUST close as sl_hit!
    const bothTouchBar = makeBar(1, 10080, 10600, 9700, 10400);
    const step2 = evaluateReplayPaperOrders(step1.nextOrders, bothTouchBar, DEFAULT_COSTS);
    expect(step2.nextOrders).toHaveLength(0);
    expect(step2.newlyClosed).toHaveLength(1);
    expect(step2.newlyClosed[0]!.reason).toBe('sl_hit');
    expect(step2.events[0]).toContain('worst-case SL-first');
  });
});

describe('pineOptimizer (70/30 In-Sample / Out-of-Sample)', () => {
  it('patches fast/slow EMA lengths and returns IS/OOS rows', () => {
    const src = `
//@version=5
strategy("EMA Cross", overlay=true)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
strategy.entry("L", strategy.long, when=ta.crossover(fast, slow))
`;
    const patched = patchFastSlow(src, 5, 34);
    expect(patched).toContain('ta.ema(close, 5)');
    expect(patched).toContain('ta.ema(close, 34)');

    const bars = Array.from({ length: 80 }, (_, i) => {
      const wave = Math.round(Math.sin(i / 4) * 300);
      const base = 10000 + wave;
      return makeBar(i, base, base + 50, base - 50, base + 10);
    });
    const rows = optimizePineStrategy(src, bars, DEFAULT_COSTS, [5, 7], [15, 21]);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]).toHaveProperty('isNetPnlScaled');
    expect(rows[0]).toHaveProperty('oosNetPnlScaled');
    expect(rows[0]).toHaveProperty('overfitWarning');
  });
});

describe('scales axis zoom & pan (mobile touch & desktop mouse parity)', () => {
  const plot: PlotRect = {
    x: 0,
    y: 0,
    width: 700,
    height: 400,
    priceAxisWidth: 82,
    timeAxisHeight: 26,
  };

  it('classifies price axis, time axis, and plot hit zones accurately (including touch margin)', () => {
    expect(getAxisHitZone(730, 150, plot)).toBe('price_axis');
    expect(getAxisHitZone(300, 415, plot)).toBe('time_axis');
    expect(getAxisHitZone(300, 200, plot)).toBe('plot');
    // Generous touch edge margin catches finger drags right on the axis border
    expect(getAxisHitZone(694, 200, plot, 10)).toBe('price_axis');
    expect(getAxisHitZone(300, 394, plot, 10)).toBe('time_axis');
  });

  it('zooms price scale vertically (up = zoom in, down = zoom out) in linear and log modes', () => {
    const zoomedOut = zoomPriceBounds(1000, 2000, 120, 'linear');
    expect(zoomedOut.max - zoomedOut.min).toBeGreaterThan(1000);
    expect((zoomedOut.min + zoomedOut.max) / 2).toBeCloseTo(1500, 4);

    const zoomedIn = zoomPriceBounds(1000, 2000, -120, 'linear');
    expect(zoomedIn.max - zoomedIn.min).toBeLessThan(1000);
    expect((zoomedIn.min + zoomedIn.max) / 2).toBeCloseTo(1500, 4);

    const logOut = zoomPriceBounds(100, 1000, 100, 'log');
    expect(logOut.min).toBeGreaterThan(0);
    expect(logOut.max / logOut.min).toBeGreaterThan(10);
  });

  it('pans price bounds vertically and respects inverted scale', () => {
    const pannedUp = panPriceBounds(1000, 2000, 100, 400, 'linear', false);
    expect(pannedUp.min).toBeCloseTo(1250, 4);
    expect(pannedUp.max).toBeCloseTo(2250, 4);

    const pannedInv = panPriceBounds(1000, 2000, 100, 400, 'linear', true);
    expect(pannedInv.min).toBeCloseTo(750, 4);
    expect(pannedInv.max).toBeCloseTo(1750, 4);
  });

  it('zooms time axis horizontally (right = wider bars, left = narrower bars) with safe clamps', () => {
    expect(zoomBarSpacing(10, 120)).toBeGreaterThan(10);
    expect(zoomBarSpacing(10, -120)).toBeLessThan(10);
    expect(zoomBarSpacing(10, 9999)).toBe(64);
    expect(zoomBarSpacing(10, -9999)).toBe(0.5);
  });
});
