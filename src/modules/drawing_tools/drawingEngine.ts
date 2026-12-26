import type { CandleRecord, CoordinateAnchor, DrawingKind, DrawingObject } from '../../contracts';
import {
  defaultStyleForKind,
  serializeDrawingStyle,
  type DrawingStyleConfig,
} from './drawingSettings';

/**
 * DRAWING_TOOLS:
 * - Strictly anchored to market coordinates (utc_ts, scaled_price) — ZERO pixel drift across zoom/TF/reload!
 * - Magnet snap searches strictly within the provided VisibleDataWindow (never leaks future replay bars!).
 * - Locked drawings ignore move/delete operations.
 * - Undo/Redo command stack.
 */

export function snapAnchorToOhlc(
  targetUtcTs: number,
  targetScaledPrice: number,
  visibleCandles: readonly CandleRecord[],
  priceScale: number,
  thresholdScaled: number,
): CoordinateAnchor {
  if (visibleCandles.length === 0) {
    return { utc_ts: targetUtcTs, scaled_price: targetScaledPrice, price_scale: priceScale };
  }
  let nearest = visibleCandles[0]!;
  let minTimeDiff = Math.abs(nearest.open_time_utc - targetUtcTs);
  for (const c of visibleCandles) {
    const d = Math.abs(c.open_time_utc - targetUtcTs);
    if (d < minTimeDiff) {
      minTimeDiff = d;
      nearest = c;
    }
  }
  const candidates = [nearest.open, nearest.high, nearest.low, nearest.close];
  let bestPrice = targetScaledPrice;
  let bestDist = thresholdScaled;
  for (const p of candidates) {
    const dist = Math.abs(p - targetScaledPrice);
    if (dist <= bestDist) {
      bestDist = dist;
      bestPrice = p;
    }
  }
  return {
    utc_ts: nearest.open_time_utc,
    scaled_price: bestPrice,
    price_scale: priceScale,
  };
}

export function createDrawing(params: {
  id: string;
  kind: DrawingKind;
  venue: string;
  symbol: string;
  anchors: readonly CoordinateAnchor[];
  color?: string;
  style?: DrawingStyleConfig;
  label?: string | null;
  zIndex?: number;
}): DrawingObject {
  const styleCfg: DrawingStyleConfig = params.style
    ? { ...params.style }
    : { ...defaultStyleForKind(params.kind), ...(params.color ? { color: params.color } : {}) };
  const resolvedLabel = params.label ?? (styleCfg.text.text.trim() ? styleCfg.text.text : null);
  return {
    id: params.id,
    schema_version: 1,
    kind: params.kind,
    venue: params.venue,
    symbol: params.symbol,
    folder_id: null,
    z_index: params.zIndex ?? 0,
    locked: false,
    visible: true,
    sync_across_layout: false,
    anchors: [...params.anchors],
    style_json: serializeDrawingStyle(styleCfg),
    label: resolvedLabel,
  };
}

export function deleteDrawingSafe(list: readonly DrawingObject[], id: string): {
  next: DrawingObject[];
  deleted: boolean;
  blockedReason: string | null;
} {
  const target = list.find((d) => d.id === id);
  if (!target) return { next: [...list], deleted: false, blockedReason: 'Not found' };
  if (target.locked) {
    return { next: [...list], deleted: false, blockedReason: 'Drawing is locked. Unlock before deleting.' };
  }
  return { next: list.filter((d) => d.id !== id), deleted: true, blockedReason: null };
}

export function toggleDrawingLock(list: readonly DrawingObject[], id: string): DrawingObject[] {
  return list.map((d) => (d.id === id ? { ...d, locked: !d.locked } : d));
}

export function toggleDrawingVisibility(list: readonly DrawingObject[], id: string): DrawingObject[] {
  return list.map((d) => (d.id === id ? { ...d, visible: !d.visible } : d));
}

export function cloneDrawing(list: readonly DrawingObject[], id: string, newId: string, priceOffsetScaled = 0): DrawingObject[] {
  const src = list.find((d) => d.id === id);
  if (!src) return [...list];
  const copy: DrawingObject = {
    ...src,
    id: newId,
    locked: false,
    visible: true,
    z_index: list.length,
    anchors: src.anchors.map((a) => ({
      ...a,
      scaled_price: a.scaled_price + priceOffsetScaled,
    })),
    label: src.label ? `${src.label} (copy)` : null,
  };
  return [...list, copy];
}

export function renameDrawing(list: readonly DrawingObject[], id: string, label: string | null): DrawingObject[] {
  return list.map((d) => (d.id === id ? { ...d, label } : d));
}

export function updateDrawingStyle(
  list: readonly DrawingObject[],
  id: string,
  style: DrawingStyleConfig,
  label?: string | null,
): DrawingObject[] {
  const json = serializeDrawingStyle(style);
  return list.map((d) =>
    d.id === id
      ? {
          ...d,
          style_json: json,
          label: label !== undefined ? label : style.text.text.trim() ? style.text.text : d.label,
        }
      : d,
  );
}

export function updateDrawingAnchors(
  list: readonly DrawingObject[],
  id: string,
  anchors: readonly CoordinateAnchor[],
): DrawingObject[] {
  return list.map((d) => (d.id === id ? { ...d, anchors: [...anchors] } : d));
}

export function reorderDrawing(
  list: readonly DrawingObject[],
  id: string,
  direction: 'up' | 'down' | 'top' | 'bottom',
): DrawingObject[] {
  const idx = list.findIndex((d) => d.id === id);
  if (idx === -1) return [...list];
  const next = [...list];
  const [item] = next.splice(idx, 1);
  if (!item) return [...list];
  if (direction === 'up') next.splice(Math.min(next.length, idx + 1), 0, item);
  else if (direction === 'down') next.splice(Math.max(0, idx - 1), 0, item);
  else if (direction === 'top') next.push(item);
  else next.unshift(item);
  return next.map((d, i) => ({ ...d, z_index: i }));
}

export function bulkSetDrawingVisibility(
  list: readonly DrawingObject[],
  ids: ReadonlySet<string>,
  visible: boolean,
): DrawingObject[] {
  return list.map((d) => (ids.has(d.id) ? { ...d, visible } : d));
}

export function bulkSetDrawingLock(
  list: readonly DrawingObject[],
  ids: ReadonlySet<string>,
  locked: boolean,
): DrawingObject[] {
  return list.map((d) => (ids.has(d.id) ? { ...d, locked } : d));
}

export function bulkDeleteDrawingsSafe(
  list: readonly DrawingObject[],
  ids: ReadonlySet<string>,
): { next: DrawingObject[]; removedCount: number; blockedCount: number } {
  let removedCount = 0;
  let blockedCount = 0;
  const next = list.filter((d) => {
    if (!ids.has(d.id)) return true;
    if (d.locked) {
      blockedCount += 1;
      return true;
    }
    removedCount += 1;
    return false;
  });
  return { next, removedCount, blockedCount };
}

export function computeRiskReward(entryScaled: number, targetScaled: number, stopScaled: number): number | null {
  const risk = Math.abs(entryScaled - stopScaled);
  if (risk === 0) return null;
  const reward = Math.abs(targetScaled - entryScaled);
  return Math.round((reward / risk) * 100) / 100;
}

/** Evaluates price on a line drawing at timestamp `utcTs` (used by ALERT_SYSTEM drawing-line crosses). */
export function evaluateTrendlinePriceAt(drawing: DrawingObject, utcTs: number): number | null {
  if (drawing.kind === 'horizontal_line') {
    return drawing.anchors[0]?.scaled_price ?? null;
  }
  if (drawing.kind === 'horizontal_ray') {
    const a0 = drawing.anchors[0];
    if (!a0 || utcTs < a0.utc_ts) return null;
    return a0.scaled_price;
  }
  if (drawing.anchors.length < 2) return null;
  const a0 = drawing.anchors[0]!;
  const a1 = drawing.anchors[1]!;
  const dt = a1.utc_ts - a0.utc_ts;
  if (dt === 0) return null; // avoid NaN slope on vertical lines
  if (drawing.kind === 'trendline' && (utcTs < Math.min(a0.utc_ts, a1.utc_ts) || utcTs > Math.max(a0.utc_ts, a1.utc_ts))) {
    return null;
  }
  const slope = (a1.scaled_price - a0.scaled_price) / dt;
  return a0.scaled_price + slope * (utcTs - a0.utc_ts);
}
