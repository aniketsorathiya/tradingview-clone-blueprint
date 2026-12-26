import { describe, expect, it } from 'vitest';
import {
  BUILTIN_CHART_TEMPLATES,
  defaultChartSettings,
  defaultIndicatorConfig,
  isIndicatorVisibleOnTimeframe,
  mergeChartSettings,
  timeframeDurationMs,
} from '../chartSettings';
import { cloneDrawing, createDrawing } from '../../drawing_tools/drawingEngine';

describe('Chart Settings (6 tabs), Indicator Configs & Clone helper', () => {
  it('provides complete decoupled Dark/Light defaults and merges partial overrides safely', () => {
    const dark = defaultChartSettings('dark');
    const light = defaultChartSettings('light');
    expect(dark.canvas.bgColor1).toBe('#131722');
    expect(light.canvas.bgColor1).toBe('#ffffff');
    expect(dark.alertsEvents.showGapBands).toBe(true);

    const merged = mergeChartSettings({ canvas: { ...dark.canvas, gridMode: 'none' } }, 'dark');
    expect(merged.canvas.gridMode).toBe('none');
    expect(merged.symbol.bodyUp).toBe('#089981');
    expect(BUILTIN_CHART_TEMPLATES.length).toBeGreaterThanOrEqual(3);
  });

  it('evaluates indicator timeframe visibility and timeframe durations', () => {
    const ema = defaultIndicatorConfig('EMA');
    expect(ema.length).toBe(20);
    expect(isIndicatorVisibleOnTimeframe(ema, '15m')).toBe(true);

    ema.visibility.minutes = false;
    expect(isIndicatorVisibleOnTimeframe(ema, '15m')).toBe(false);
    expect(isIndicatorVisibleOnTimeframe(ema, '1h')).toBe(true);

    ema.visible = false;
    expect(isIndicatorVisibleOnTimeframe(ema, '1h')).toBe(false);

    expect(timeframeDurationMs('1m')).toBe(60_000);
    expect(timeframeDurationMs('15m')).toBe(900_000);
    expect(timeframeDurationMs('4h')).toBe(14_400_000);
  });

  it('clones drawings cleanly with unlocked state and optional price offset', () => {
    const a = { utc_ts: 1_700_000_000_000, scaled_price: 360000, price_scale: 2 };
    const orig = { ...createDrawing({ id: 'd1', kind: 'horizontal_line', venue: 'dukascopy', symbol: 'XAUUSD', anchors: [a], label: 'S/R' }), locked: true };
    const next = cloneDrawing([orig], 'd1', 'd2', 500);
    expect(next.length).toBe(2);
    expect(next[1]!.id).toBe('d2');
    expect(next[1]!.locked).toBe(false);
    expect(next[1]!.anchors[0]!.scaled_price).toBe(360500);
    expect(next[1]!.label).toBe('S/R (copy)');
  });
});
