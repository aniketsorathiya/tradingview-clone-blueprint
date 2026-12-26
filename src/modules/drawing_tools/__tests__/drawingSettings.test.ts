import { describe, expect, it } from 'vitest';
import {
  bulkDeleteDrawingsSafe,
  bulkSetDrawingLock,
  bulkSetDrawingVisibility,
  createDrawing,
  evaluateTrendlinePriceAt,
  renameDrawing,
  reorderDrawing,
  updateDrawingAnchors,
  updateDrawingStyle,
} from '../drawingEngine';
import {
  computePositionMetrics,
  defaultStyleForKind,
  hexToRgba,
  isDrawingVisibleForTimeframe,
  lineDashForStyle,
  parseDrawingStyle,
  supportsDrawingAlert,
} from '../drawingSettings';

describe('Drawing settings, templates, theme helpers & bulk Object Tree operations', () => {
  const anchorA = { utc_ts: 1_700_000_000_000, scaled_price: 360000, price_scale: 2 };
  const anchorB = { utc_ts: 1_700_003_600_000, scaled_price: 365000, price_scale: 2 };

  it('remains backwards-compatible with legacy { color, width } style_json', () => {
    const legacy = {
      ...createDrawing({ id: 'd_leg', kind: 'trendline', venue: 'dukascopy', symbol: 'XAUUSD', anchors: [anchorA, anchorB] }),
      style_json: '{"color":"#ef5350","width":3}',
    };
    const parsed = parseDrawingStyle(legacy, 'dark');
    expect(parsed.color).toBe('#ef5350');
    expect(parsed.width).toBe(3);
    expect(parsed.lineStyle).toBe('solid');
    expect(parsed.visibility.minutes).toBe(true);
    expect(parsed.fibLevels.length).toBeGreaterThan(0);
  });

  it('filters timeframe visibility and maps line styles & colors accurately', () => {
    const style = defaultStyleForKind('fib_retracement', 'light');
    style.visibility.minutes = false;
    expect(isDrawingVisibleForTimeframe(style, '15m')).toBe(false);
    expect(isDrawingVisibleForTimeframe(style, '1h')).toBe(true);
    expect(isDrawingVisibleForTimeframe(style, '1d')).toBe(true);

    expect(lineDashForStyle('solid', 2)).toEqual([]);
    expect(lineDashForStyle('dashed', 2).length).toBe(2);
    expect(lineDashForStyle('dotted', 2).length).toBe(2);
    expect(hexToRgba('#2962ff', 50)).toBe('rgba(41,98,255,0.50)');
    expect(supportsDrawingAlert('horizontal_ray')).toBe(true);
    expect(supportsDrawingAlert('brush')).toBe(false);
  });

  it('computes Long/Short position sizing, R:R, notional, and margin accurately', () => {
    const cfg = defaultStyleForKind('long_position', 'dark').position;
    cfg.accountSize = 10_000;
    cfg.riskMode = 'percent';
    cfg.riskValue = 2; // $200 risk
    cfg.leverage = 10;
    cfg.qtyPrecision = 2;
    // Entry 100, TP 115 (+15), SL 95 (-5) => R:R = 3.0, qty = 200 / 5 = 40
    const pm = computePositionMetrics(10000, 11500, 9500, 2, cfg);
    expect(pm.rr).toBe(3);
    expect(pm.riskAmount).toBe(200);
    expect(pm.qty).toBe(40);
    expect(pm.rewardAmount).toBe(600);
    expect(pm.notional).toBe(4000);
    expect(pm.marginRequired).toBe(400);
  });

  it('supports rename, reorder, style/anchor updates, horizontal_ray alert evaluation, and safe bulk delete', () => {
    const d1 = createDrawing({ id: 'd1', kind: 'horizontal_ray', venue: 'dukascopy', symbol: 'XAUUSD', anchors: [anchorA] });
    const d2 = createDrawing({ id: 'd2', kind: 'trendline', venue: 'dukascopy', symbol: 'XAUUSD', anchors: [anchorA, anchorB] });
    const d3 = createDrawing({ id: 'd3', kind: 'pitchfork', venue: 'dukascopy', symbol: 'XAUUSD', anchors: [anchorA, anchorB, anchorA] });

    expect(evaluateTrendlinePriceAt(d1, anchorA.utc_ts - 1000)).toBeNull();
    expect(evaluateTrendlinePriceAt(d1, anchorA.utc_ts + 5000)).toBe(anchorA.scaled_price);

    let list = [d1, d2, d3];
    list = renameDrawing(list, 'd1', 'Key Support');
    expect(list.find((d) => d.id === 'd1')?.label).toBe('Key Support');

    const st = defaultStyleForKind('horizontal_ray', 'dark');
    st.color = '#f59e0b';
    st.lineStyle = 'dashed';
    st.text.text = 'NY Low';
    list = updateDrawingStyle(list, 'd1', st);
    expect(parseDrawingStyle(list.find((d) => d.id === 'd1')!).color).toBe('#f59e0b');
    expect(list.find((d) => d.id === 'd1')?.label).toBe('NY Low');

    list = updateDrawingAnchors(list, 'd1', [{ ...anchorA, scaled_price: 361234 }]);
    expect(list.find((d) => d.id === 'd1')?.anchors[0]?.scaled_price).toBe(361234);

    list = reorderDrawing(list, 'd1', 'top');
    expect(list[list.length - 1]?.id).toBe('d1');

    const sel = new Set(['d1', 'd2']);
    list = bulkSetDrawingVisibility(list, sel, false);
    expect(list.find((d) => d.id === 'd1')?.visible).toBe(false);
    expect(list.find((d) => d.id === 'd3')?.visible).toBe(true);

    list = bulkSetDrawingLock(list, new Set(['d2']), true);
    const del = bulkDeleteDrawingsSafe(list, sel);
    expect(del.removedCount).toBe(1);
    expect(del.blockedCount).toBe(1);
    expect(del.next.map((d) => d.id)).toEqual(['d2', 'd3']);
  });
});
