import type { CandleRecord } from '../../contracts';
import { computeVolumeProfile, type VolumeProfileResult } from './overlaysEngine';

export interface AnchoredVwapPoint {
  idx: number;
  vwap: number;
  upper1: number;
  lower1: number;
  upper2: number;
  lower2: number;
}

export interface AnchoredVwapResult {
  available: boolean;
  reason?: string;
  points: AnchoredVwapPoint[];
}

/**
 * Computes Anchored VWAP + ±1σ / ±2σ standard deviation bands starting at `startIdx`.
 * Strictly requires reported volume — refuses to fabricate equal-weight fake VWAP!
 */
export function computeAnchoredVwap(
  candles: readonly CandleRecord[],
  startIdx: number,
): AnchoredVwapResult {
  const from = Math.max(0, Math.min(candles.length - 1, Math.floor(startIdx)));
  if (candles.length === 0) {
    return { available: false, reason: 'No candles loaded', points: [] };
  }
  let cumPV = 0;
  let cumV = 0;
  let cumP2V = 0;
  const points: AnchoredVwapPoint[] = [];

  for (let i = from; i < candles.length; i++) {
    const c = candles[i]!;
    if (c.volume_status !== 'reported' || c.volume === null || c.volume <= 0) continue;
    const typical = (c.high + c.low + c.close) / 3;
    cumPV += typical * c.volume;
    cumP2V += typical * typical * c.volume;
    cumV += c.volume;
    const vwap = cumPV / cumV;
    const variance = Math.max(0, cumP2V / cumV - vwap * vwap);
    const sd = Math.sqrt(variance);
    points.push({
      idx: i,
      vwap,
      upper1: vwap + sd,
      lower1: vwap - sd,
      upper2: vwap + 2 * sd,
      lower2: vwap - 2 * sd,
    });
  }

  if (points.length === 0) {
    return {
      available: false,
      reason: 'Anchored VWAP N/A (no reported volume from anchor)',
      points: [],
    };
  }
  return { available: true, points };
}

/**
 * Computes Fixed-Range Volume Profile between two bar indices strictly from reported volume.
 */
export function computeFixedRangeVolumeProfile(
  candles: readonly CandleRecord[],
  idxA: number,
  idxB: number,
  numBins = 24,
): VolumeProfileResult {
  const startIdx = Math.max(0, Math.min(candles.length, Math.floor(Math.min(idxA, idxB))));
  const endIdx = Math.max(startIdx + 1, Math.min(candles.length, Math.floor(Math.max(idxA, idxB)) + 1));
  return computeVolumeProfile(candles, startIdx, endIdx, numBins);
}
