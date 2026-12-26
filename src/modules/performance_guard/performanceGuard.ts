import type { CandleRecord, FrameBudget, MemoryPressureLevel } from '../../contracts';

/**
 * PERFORMANCE_GUARD:
 * - Monitors frame time (FPS, p95), tick arrival rate, and memory pressure.
 * - Coalesces live tick bursts into a single animation frame per visible pane.
 * - Downsamples ONLY visual render buckets while strictly preserving exact min(low) and max(high).
 * - FORBIDDEN to drop/alter underlying OHLC records or kill alerts/replay accuracy.
 */

export interface PerfSnapshot {
  avgFps: number;
  p95FrameMs: number;
  sampleCount: number;
  pressure: MemoryPressureLevel;
  estimatedHeapMb: number | null;
}

export class FrameMetricsCollector {
  private readonly samples: number[] = [];
  private readonly maxSamples: number;

  constructor(maxSamples = 120) {
    this.maxSamples = maxSamples;
  }

  recordFrame(durationMs: number): void {
    if (!Number.isFinite(durationMs) || durationMs < 0) return;
    this.samples.push(durationMs);
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
    }
  }

  snapshot(): PerfSnapshot {
    const n = this.samples.length;
    if (n === 0) {
      return {
        avgFps: 60,
        p95FrameMs: 0,
        sampleCount: 0,
        pressure: 'normal',
        estimatedHeapMb: readHeapMb(),
      };
    }
    const sum = this.samples.reduce((a, b) => a + b, 0);
    const avgMs = sum / n;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
    const p95 = sorted[p95Idx] ?? 0;
    const heapMb = readHeapMb();

    let pressure: MemoryPressureLevel = 'normal';
    if (p95 > 40 || (heapMb !== null && heapMb > 1500)) {
      pressure = 'critical';
    } else if (p95 > 22 || (heapMb !== null && heapMb > 900)) {
      pressure = 'elevated';
    }

    return {
      avgFps: avgMs > 0 ? Math.min(240, Math.round(1000 / avgMs)) : 60,
      p95FrameMs: Math.round(p95 * 100) / 100,
      sampleCount: n,
      pressure,
      estimatedHeapMb: heapMb,
    };
  }
}

export function computeFrameBudget(
  paneId: string,
  isVisible: boolean,
  isFocused: boolean,
  pressure: MemoryPressureLevel,
): FrameBudget {
  if (!isVisible) {
    return {
      pane_id: paneId,
      is_visible: false,
      is_focused: false,
      target_fps: 2,
      coalesce_ticks_ms: 500,
      pressure,
    };
  }
  const targetFps = pressure === 'critical' ? 20 : isFocused ? 60 : pressure === 'elevated' ? 30 : 45;
  return {
    pane_id: paneId,
    is_visible: true,
    is_focused: isFocused,
    target_fps: targetFps,
    coalesce_ticks_ms: Math.round(1000 / targetFps),
    pressure,
  };
}

export interface VisualEnvelopeBucket {
  startIndex: number;
  endIndex: number;
  open: number;
  high: number; // EXACT max(high) — NEVER dropped
  low: number;  // EXACT min(low) — NEVER dropped
  close: number;
  open_time_utc: number;
  hasPartial: boolean;
}

/**
 * Non-destructive visual envelope summarization when far more bars than pixels exist.
 * Preserves EXACT extreme highs and lows across every bucket so wicks never vanish.
 */
export function buildVisualEnvelope(
  candles: readonly CandleRecord[],
  startIdx: number,
  endIdx: number,
  maxBuckets: number,
): VisualEnvelopeBucket[] {
  const safeStart = Math.max(0, startIdx);
  const safeEnd = Math.min(candles.length, endIdx);
  const span = safeEnd - safeStart;
  if (span <= 0 || maxBuckets <= 0) return [];
  const bucketCount = Math.min(span, maxBuckets);
  const step = span / bucketCount;
  const out: VisualEnvelopeBucket[] = [];

  for (let b = 0; b < bucketCount; b++) {
    const s = safeStart + Math.floor(b * step);
    const e = Math.min(safeEnd, Math.max(s + 1, safeStart + Math.floor((b + 1) * step)));
    const first = candles[s]!;
    let high = first.high;
    let low = first.low;
    let hasPartial = false;
    for (let i = s; i < e; i++) {
      const c = candles[i]!;
      if (c.high > high) high = c.high;
      if (c.low < low) low = c.low;
      if (c.quality_flag === 'partial_bar' || !c.is_closed) hasPartial = true;
    }
    const last = candles[e - 1]!;
    out.push({
      startIndex: s,
      endIndex: e - 1,
      open: first.open,
      high,
      low,
      close: last.close,
      open_time_utc: first.open_time_utc,
      hasPartial,
    });
  }
  return out;
}

/** Hard execution step/time watchdog helper for custom scripts & heavy indicator runs. */
export function createExecutionWatchdog(maxSteps: number, maxMs: number) {
  let steps = 0;
  const startedAt = performance.now();
  return {
    tick() {
      steps += 1;
      if (steps > maxSteps) {
        throw new Error(`SCRIPT_WATCHDOG_TIMEOUT: exceeded step budget (${maxSteps} steps)`);
      }
      if ((steps & 255) === 0 && performance.now() - startedAt > maxMs) {
        throw new Error(`SCRIPT_WATCHDOG_TIMEOUT: exceeded time budget (${maxMs}ms)`);
      }
    },
    getSteps: () => steps,
  };
}

function readHeapMb(): number | null {
  const perf = globalThis.performance as Performance & {
    memory?: { usedJSHeapSize: number };
  };
  if (perf?.memory && typeof perf.memory.usedJSHeapSize === 'number') {
    return Math.round((perf.memory.usedJSHeapSize / (1024 * 1024)) * 10) / 10;
  }
  return null;
}
