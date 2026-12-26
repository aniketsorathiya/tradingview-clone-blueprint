import { describe, expect, it } from 'vitest';
import type { CandleRecord, ExecutionCostConfig } from '../../../contracts';
import { computeAnchoredVwap, computeFixedRangeVolumeProfile } from '../anchoredTools';
import { alignComparisonSeries, computeRollingCorrelation } from '../correlationEngine';
import { computeMtfTrendMatrix } from '../../indicator_engine/mtfMatrix';
import { filterCandlesBySession, runMonteCarlo } from '../../indicator_engine/monteCarlo';
import { DEFAULT_PROP_CONFIG, evaluatePropChallenge } from '../../replay_engine/propSimulator';
import { evaluateReplayPaperOrders, moveOrderToBreakEven, type ReplayClosedPaperTrade } from '../../replay_engine/replayOrderEngine';
import { buildReplayHtmlReport } from '../../replay_engine/replayReportExport';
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

const COSTS: ExecutionCostConfig = {
  spread_points: 5,
  slippage_points: 5,
  commission_bps: 4,
  explicit_gross_no_cost_mode: false,
  intrabar_conflict_policy: 'worst_case_sl_first',
};

describe('anchoredTools (Anchored VWAP & Fixed-Range Volume Profile)', () => {
  it('computes Anchored VWAP and ordered ±1σ/±2σ bands strictly from reported volume', () => {
    const bars = [
      makeBar(0, 10000, 10200, 9900, 10100, 50),
      makeBar(1, 10100, 10400, 10000, 10300, 150),
      makeBar(2, 10300, 10600, 10200, 10500, 200),
    ];
    const av = computeAnchoredVwap(bars, 0);
    expect(av.available).toBe(true);
    expect(av.points).toHaveLength(3);
    const last = av.points[2]!;
    expect(last.lower2).toBeLessThanOrEqual(last.lower1);
    expect(last.lower1).toBeLessThanOrEqual(last.vwap);
    expect(last.vwap).toBeLessThanOrEqual(last.upper1);
    expect(last.upper1).toBeLessThanOrEqual(last.upper2);
  });

  it('refuses to fabricate Anchored VWAP when volume is missing', () => {
    const bars = [
      makeBar(0, 10000, 10100, 9900, 10050, null, 'missing'),
      makeBar(1, 10050, 10200, 10000, 10150, null, 'missing'),
    ];
    const av = computeAnchoredVwap(bars, 0);
    expect(av.available).toBe(false);
    expect(av.points).toHaveLength(0);
    expect(av.reason).toContain('no reported volume');
  });

  it('computes Fixed-Range Volume Profile with valid POC on reported volume', () => {
    const bars = [
      makeBar(0, 10000, 10200, 9900, 10150, 100),
      makeBar(1, 10150, 10250, 10100, 10200, 500),
      makeBar(2, 10200, 10400, 10150, 10350, 100),
    ];
    const vp = computeFixedRangeVolumeProfile(bars, 0, 2, 10);
    expect(vp.available).toBe(true);
    expect(vp.maxVol).toBeGreaterThan(0);
    expect(vp.pocPrice).toBeGreaterThanOrEqual(9900);
    expect(vp.pocPrice).toBeLessThanOrEqual(10400);
  });
});

describe('correlationEngine (Dual-Symbol Comparison & Rolling Pearson)', () => {
  it('aligns strictly by UTC timestamp and produces +1 correlation for identical series', () => {
    const base = Array.from({ length: 30 }, (_, i) => makeBar(i, 10000 + i * 20, 10050 + i * 20, 9950 + i * 20, 10010 + i * 25 + ((i % 3) * 15)));
    const comp = [...base];
    const aligned = alignComparisonSeries(base, comp);
    expect(aligned).toHaveLength(30);
    expect(aligned[0]!.basePct).toBe(0);
    expect(aligned[0]!.compPct).toBe(0);

    const corr = computeRollingCorrelation(base, comp, 10);
    const valid = corr.filter((v): v is number => v !== null);
    expect(valid.length).toBeGreaterThan(0);
    for (const v of valid) {
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
      expect(v).toBeCloseTo(1, 6);
    }
  });

  it('produces negative correlation for inverted returns and skips unmatched timestamps', () => {
    const base = Array.from({ length: 30 }, (_, i) => {
      const c = 10000 + (i % 2 === 0 ? 100 : -100) + i * 5;
      return makeBar(i, c, c + 10, c - 10, c);
    });
    const inv = Array.from({ length: 30 }, (_, i) => {
      const c = 10000 - (i % 2 === 0 ? 100 : -100) - i * 5;
      return makeBar(i, c, c + 10, c - 10, c);
    });
    const corr = computeRollingCorrelation(base, inv, 10);
    const last = corr[corr.length - 1];
    expect(last).not.toBeNull();
    expect(last!).toBeLessThan(-0.9);
  });
});

describe('mtfMatrix (Multi-Timeframe Trend Matrix)', () => {
  it('returns N/A cleanly when history is too short and computes biases on sufficient closed bars', () => {
    const shortBars = Array.from({ length: 10 }, (_, i) => makeBar(i, 10000 + i * 10, 10020 + i * 10, 9990 + i * 10, 10010 + i * 10));
    const shortRows = computeMtfTrendMatrix(shortBars, 'BTCUSDT', ['1h']);
    expect(shortRows[0]!.emaCross).toBe('N/A');
    expect(shortRows[0]!.supertrend).toBe('N/A');

    const longBars = Array.from({ length: 50 }, (_, i) => makeBar(i, 10000 + i * 50, 10040 + i * 50, 9980 + i * 50, 10030 + i * 50));
    const longRows = computeMtfTrendMatrix(longBars, 'BTCUSDT', ['1h']);
    expect(longRows[0]!.emaCross).toBe('BULL');
    expect(longRows[0]!.rsiState).toBe('BULL');
    expect(longRows[0]!.supertrend).toBe('BULL');
  });
});

describe('monteCarlo & session filter', () => {
  it('runs deterministic seeded Monte Carlo with ordered percentiles and calculates risk of ruin', () => {
    const pnls = [300, -150, 420, -100, 250, -200, 380, -80, 190, -120];
    const a = runMonteCarlo(pnls, 10_000, 200, 123);
    const b = runMonteCarlo(pnls, 10_000, 200, 123);
    expect(a).toEqual(b);
    expect(a.runs).toBe(200);
    expect(a.p5FinalEquity).toBeLessThanOrEqual(a.p50FinalEquity);
    expect(a.p50FinalEquity).toBeLessThanOrEqual(a.p95FinalEquity);
    expect(a.worstMaxDrawdownPct).toBeGreaterThanOrEqual(a.medianMaxDrawdownPct);

    const losing = Array.from({ length: 20 }, () => -600);
    const ruined = runMonteCarlo(losing, 10_000, 100, 7);
    expect(ruined.riskOfRuinPct).toBe(100);
  });

  it('filters candles by UTC session and weekdays', () => {
    // 2026-06-01 is a Monday
    const bars = Array.from({ length: 24 }, (_, h) => makeBar(h, 100, 101, 99, 100));
    const asian = filterCandlesBySession(bars, 'asian');
    expect(asian.every((b) => new Date(b.open_time_utc).getUTCHours() < 8)).toBe(true);
    expect(asian).toHaveLength(8);
    expect(filterCandlesBySession(bars, 'weekdays')).toHaveLength(24);
  });
});

describe('propSimulator (Prop-Firm Challenge Simulator)', () => {
  const mkTrade = (id: string, dayOffset: number, netUsd: number): ReplayClosedPaperTrade => ({
    id,
    symbol: 'BTCUSDT',
    side: 'long',
    entryPriceScaled: 10000,
    exitPriceScaled: 10500,
    slScaled: 9800,
    tpScaled: 11000,
    qty: 1,
    entryTsUtc: Date.UTC(2026, 5, 1 + dayOffset, 9, 0, 0),
    exitTsUtc: Date.UTC(2026, 5, 1 + dayOffset, 10, 0, 0),
    grossPnlScaled: Math.round(netUsd * 100),
    netPnlScaled: Math.round(netUsd * 100),
    reason: 'tp_hit',
  });

  it('detects PASSED when profit target and minimum trading days are reached cleanly', () => {
    const trades = [
      mkTrade('t1', 0, 2500),
      mkTrade('t2', 1, 2500),
      mkTrade('t3', 2, 2000),
      mkTrade('t4', 3, 2000),
    ];
    const st = evaluatePropChallenge(trades, 2, DEFAULT_PROP_CONFIG);
    expect(st.state).toBe('PASSED');
    expect(st.tradingDaysCount).toBe(4);
    expect(st.totalPnlPct).toBe(9);
  });

  it('detects FAILED on daily loss breach and trailing drawdown breach', () => {
    const dailyBreach = [mkTrade('t1', 0, -5200)];
    const stDaily = evaluatePropChallenge(dailyBreach, 2, DEFAULT_PROP_CONFIG);
    expect(stDaily.state).toBe('FAILED');
    expect(stDaily.failReason).toContain('Daily loss limit');

    const trailingCfg = { ...DEFAULT_PROP_CONFIG, maxDailyLossPct: 20, maxTotalLossPct: 8, trailingDrawdown: true };
    const trailingTrades = [mkTrade('t1', 0, 6000), mkTrade('t2', 1, -4500), mkTrade('t3', 2, -4500)];
    const stTrail = evaluatePropChallenge(trailingTrades, 2, trailingCfg);
    expect(stTrail.state).toBe('FAILED');
    expect(stTrail.failReason).toContain('trailing drawdown');
  });
});

describe('replayOrderEngine (Break-Even, Partial TP1/TP2/TP3, Trailing Stop, MAE/MFE, SL-first)', () => {
  it('moves Stop Loss to exact break-even including spread buffer', () => {
    const order: PaperOrder = {
      id: 'o1',
      symbol: 'BTCUSDT',
      side: 'buy',
      type: 'market',
      priceScaled: 10000,
      slScaled: 9800,
      tpScaled: 10500,
      qty: 1,
      status: 'filled',
      createdAtUtc: 0,
    };
    const be = moveOrderToBreakEven(order, COSTS);
    expect(be.slScaled).toBe(10005);
  });

  it('applies worst-case SL-first when a single bar hits both SL and TP1', () => {
    const order: PaperOrder = {
      id: 'o2',
      symbol: 'BTCUSDT',
      side: 'buy',
      type: 'market',
      priceScaled: 10000,
      slScaled: 9800,
      tpScaled: 10400,
      qty: 1,
      status: 'filled',
      createdAtUtc: 0,
    };
    const bar = makeBar(0, 10000, 10500, 9700, 10300);
    const res = evaluateReplayPaperOrders([order], bar, COSTS);
    expect(res.nextOrders).toHaveLength(0);
    expect(res.newlyClosed).toHaveLength(1);
    expect(res.newlyClosed[0]!.reason).toBe('sl_hit');
  });

  it('executes partial TP1 close, moves trailing stop monotonically, and tracks exact MAE/MFE', () => {
    const order: PaperOrder = {
      id: 'o3',
      symbol: 'BTCUSDT',
      side: 'buy',
      type: 'market',
      priceScaled: 10000,
      slScaled: 9800,
      tpScaled: 10300,
      tp2Scaled: 10600,
      tp1Pct: 50,
      trailingStopPoints: 150,
      checklistPct: 75,
      qty: 2,
      status: 'filled',
      createdAtUtc: 0,
    };
    const bar1 = makeBar(0, 10000, 10350, 9950, 10300);
    const r1 = evaluateReplayPaperOrders([order], bar1, { ...COSTS, explicit_gross_no_cost_mode: true });
    expect(r1.newlyClosed).toHaveLength(1);
    expect(r1.newlyClosed[0]!.reason).toBe('tp1_partial');
    expect(r1.newlyClosed[0]!.qty).toBe(1);
    expect(r1.newlyClosed[0]!.checklistPct).toBe(75);
    expect(r1.newlyClosed[0]!.maeScaled).toBe(50);
    expect(r1.newlyClosed[0]!.mfeScaled).toBe(350);
    expect(r1.nextOrders).toHaveLength(1);
    expect(r1.nextOrders[0]!.slScaled).toBe(10200); // 10350 - 150

    // Pullback bar stays above trailing stop (10200): stop must NOT move backward
    const bar2 = makeBar(1, 10300, 10310, 10220, 10260);
    const r2 = evaluateReplayPaperOrders(r1.nextOrders, bar2, { ...COSTS, explicit_gross_no_cost_mode: true });
    expect(r2.nextOrders[0]!.slScaled).toBe(10200);

    // Hit trailing stop
    const bar3 = makeBar(2, 10260, 10270, 10180, 10190);
    const r3 = evaluateReplayPaperOrders(r2.nextOrders, bar3, { ...COSTS, explicit_gross_no_cost_mode: true });
    expect(r3.nextOrders).toHaveLength(0);
    expect(r3.newlyClosed[0]!.reason).toBe('trailing_stop');
  });
});

describe('replayReportExport (Annotated HTML Report)', () => {
  it('escapes HTML safely and embeds SVG equity curve and snapshot data URI', () => {
    const html = buildReplayHtmlReport({
      symbol: 'XAU/USD<script>',
      timeframe: '15m',
      priceScale: 2,
      trades: [
        {
          id: 'tr_1',
          symbol: 'XAU/USD<script>',
          side: 'long',
          entryPriceScaled: 265000,
          exitPriceScaled: 266000,
          slScaled: 264500,
          tpScaled: 266000,
          qty: 1,
          entryTsUtc: Date.UTC(2026, 5, 1, 9, 0, 0),
          exitTsUtc: Date.UTC(2026, 5, 1, 10, 0, 0),
          grossPnlScaled: 1000,
          netPnlScaled: 980,
          maeScaled: 264800,
          mfeScaled: 266100,
          checklistPct: 100,
          setupTag: 'BOS Retest',
          emotionTag: 'Disciplined',
          notes: 'Clean <b>entry</b>',
          reason: 'tp_hit',
        },
      ],
      snapshots: { tr_1: 'data:image/png;base64,AAAA' },
    });
    expect(html).toContain('<svg');
    expect(html).toContain('data:image/png;base64,AAAA');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;b&gt;entry&lt;/b&gt;');
    expect(html).not.toContain('XAU/USD<script>');
  });
});
