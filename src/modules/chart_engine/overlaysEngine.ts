import type { CandleRecord } from '../../contracts';

// --- Sessions & Killzones (DST-aware London & NY via Intl.DateTimeFormat) ---
export interface SessionBand {
  label: 'Asian' | 'London' | 'NY' | 'LDN KZ' | 'NY KZ';
  startIdx: number;
  endIdx: number;
  color: string;
}

const ldnFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false });
const nyFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false });

function minutesInTz(utcMs: number, fmt: Intl.DateTimeFormat): number {
  const parts = fmt.formatToParts(new Date(utcMs));
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return h * 60 + m;
}

export function computeSessionBands(
  candles: readonly CandleRecord[],
  startIdx: number,
  endIdx: number,
  showSessions: boolean,
  showKillzones: boolean,
): SessionBand[] {
  if (!showSessions && !showKillzones) return [];
  const bands: SessionBand[] = [];
  const active: Partial<Record<SessionBand['label'], number>> = {};

  const flush = (label: SessionBand['label'], idx: number, color: string) => {
    const s = active[label];
    if (s !== undefined) {
      bands.push({ label, startIdx: s, endIdx: idx, color });
      delete active[label];
    }
  };

  const track = (label: SessionBand['label'], inside: boolean, idx: number, color: string) => {
    if (inside && active[label] === undefined) active[label] = idx;
    if (!inside && active[label] !== undefined) flush(label, idx, color);
  };

  for (let i = startIdx; i < endIdx; i++) {
    const ts = candles[i]!.open_time_utc;
    const d = new Date(ts);
    const utcMin = d.getUTCHours() * 60 + d.getUTCMinutes();
    if (showSessions) {
      track('Asian', utcMin >= 0 && utcMin < 8 * 60, i, 'rgba(139,92,246,0.08)');
      const ldnMin = minutesInTz(ts, ldnFmt);
      track('London', ldnMin >= 8 * 60 && ldnMin < 16 * 60 + 30, i, 'rgba(59,130,246,0.08)');
      const nyMin = minutesInTz(ts, nyFmt);
      track('NY', nyMin >= 8 * 60 && nyMin < 17 * 60, i, 'rgba(245,158,11,0.08)');
    }
    if (showKillzones) {
      const ldnMin = minutesInTz(ts, ldnFmt);
      const nyMin = minutesInTz(ts, nyFmt);
      track('LDN KZ', ldnMin >= 7 * 60 && ldnMin < 10 * 60, i, 'rgba(14,165,233,0.13)');
      track('NY KZ', nyMin >= 8 * 60 && nyMin < 11 * 60, i, 'rgba(249,115,22,0.13)');
    }
  }
  const last = Math.max(startIdx, endIdx - 1);
  if (showSessions) {
    flush('Asian', last, 'rgba(139,92,246,0.08)');
    flush('London', last, 'rgba(59,130,246,0.08)');
    flush('NY', last, 'rgba(245,158,11,0.08)');
  }
  if (showKillzones) {
    flush('LDN KZ', last, 'rgba(14,165,233,0.13)');
    flush('NY KZ', last, 'rgba(249,115,22,0.13)');
  }
  return bands;
}

// --- Key Levels: PDH/PDL, PWH/PWL, Opening Range Breakout (ORB) ---
export interface KeyLevelLine {
  label: string;
  priceScaled: number;
  color: string;
  dash: number[];
}

function isoWeekKey(ts: number): string {
  const d = new Date(ts);
  const day = (d.getUTCDay() + 6) % 7;
  const mon = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
  return mon.toISOString().slice(0, 10);
}

export function computeKeyLevels(
  candles: readonly CandleRecord[],
  opts: { pdhPdl: boolean; pwhPwl: boolean; orb: boolean; orbMinutes: number },
): KeyLevelLine[] {
  if (candles.length === 0) return [];
  const levels: KeyLevelLine[] = [];
  const lastDay = new Date(candles[candles.length - 1]!.open_time_utc).toISOString().slice(0, 10);

  if (opts.pdhPdl) {
    let prevDay: string | null = null;
    for (let i = candles.length - 1; i >= 0; i--) {
      const dk = new Date(candles[i]!.open_time_utc).toISOString().slice(0, 10);
      if (dk < lastDay) {
        prevDay = dk;
        break;
      }
    }
    if (prevDay) {
      let hi = -Infinity;
      let lo = Infinity;
      for (const c of candles) {
        const dk = new Date(c.open_time_utc).toISOString().slice(0, 10);
        if (dk === prevDay) {
          if (c.high > hi) hi = c.high;
          if (c.low < lo) lo = c.low;
        }
      }
      if (Number.isFinite(hi)) levels.push({ label: 'PDH', priceScaled: hi, color: '#0ea5e9', dash: [6, 3] });
      if (Number.isFinite(lo)) levels.push({ label: 'PDL', priceScaled: lo, color: '#0ea5e9', dash: [6, 3] });
    }
  }

  if (opts.pwhPwl) {
    const curWeek = isoWeekKey(candles[candles.length - 1]!.open_time_utc);
    let prevWeek: string | null = null;
    for (let i = candles.length - 1; i >= 0; i--) {
      const wk = isoWeekKey(candles[i]!.open_time_utc);
      if (wk < curWeek) {
        prevWeek = wk;
        break;
      }
    }
    if (prevWeek) {
      let hi = -Infinity;
      let lo = Infinity;
      for (const c of candles) {
        if (isoWeekKey(c.open_time_utc) === prevWeek) {
          if (c.high > hi) hi = c.high;
          if (c.low < lo) lo = c.low;
        }
      }
      if (Number.isFinite(hi)) levels.push({ label: 'PWH', priceScaled: hi, color: '#a855f7', dash: [8, 4] });
      if (Number.isFinite(lo)) levels.push({ label: 'PWL', priceScaled: lo, color: '#a855f7', dash: [8, 4] });
    }
  }

  if (opts.orb) {
    const dayBars = candles.filter((c) => new Date(c.open_time_utc).toISOString().slice(0, 10) === lastDay);
    if (dayBars.length > 0) {
      const startTs = dayBars[0]!.open_time_utc;
      const cutoff = startTs + Math.max(15, opts.orbMinutes) * 60_000;
      let hi = -Infinity;
      let lo = Infinity;
      for (const c of dayBars) {
        if (c.open_time_utc < cutoff) {
          if (c.high > hi) hi = c.high;
          if (c.low < lo) lo = c.low;
        }
      }
      if (Number.isFinite(hi)) levels.push({ label: `ORB ${opts.orbMinutes}m H`, priceScaled: hi, color: '#f59e0b', dash: [4, 2] });
      if (Number.isFinite(lo)) levels.push({ label: `ORB ${opts.orbMinutes}m L`, priceScaled: lo, color: '#f59e0b', dash: [4, 2] });
    }
  }

  return levels;
}

// --- Visible Range Volume Profile (strictly from reported volume!) ---
export interface VolumeProfileResult {
  available: boolean;
  reason?: string;
  bins: { priceLow: number; priceHigh: number; vol: number; bullVol: number; bearVol: number }[];
  maxVol: number;
  pocPrice: number;
  vahPrice: number;
  valPrice: number;
}

export function computeVolumeProfile(
  candles: readonly CandleRecord[],
  startIdx: number,
  endIdx: number,
  numBins = 28,
): VolumeProfileResult {
  let lo = Infinity;
  let hi = -Infinity;
  let reportedCount = 0;
  for (let i = startIdx; i < endIdx; i++) {
    const c = candles[i]!;
    if (c.low < lo) lo = c.low;
    if (c.high > hi) hi = c.high;
    if (c.volume_status === 'reported' && c.volume !== null && c.volume > 0) reportedCount++;
  }
  if (reportedCount === 0 || !Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) {
    return {
      available: false,
      reason: 'Volume Profile N/A (feed has no reported volume)',
      bins: [],
      maxVol: 0,
      pocPrice: 0,
      vahPrice: 0,
      valPrice: 0,
    };
  }
  const step = (hi - lo) / numBins;
  const bins = Array.from({ length: numBins }, (_, b) => ({
    priceLow: lo + b * step,
    priceHigh: lo + (b + 1) * step,
    vol: 0,
    bullVol: 0,
    bearVol: 0,
  }));
  let totalVol = 0;
  for (let i = startIdx; i < endIdx; i++) {
    const c = candles[i]!;
    if (c.volume_status !== 'reported' || c.volume === null || c.volume <= 0) continue;
    const typical = (c.high + c.low + c.close) / 3;
    const bIdx = Math.max(0, Math.min(numBins - 1, Math.floor((typical - lo) / step)));
    const bin = bins[bIdx]!;
    bin.vol += c.volume;
    if (c.close >= c.open) bin.bullVol += c.volume;
    else bin.bearVol += c.volume;
    totalVol += c.volume;
  }
  let maxVol = 0;
  let pocIdx = 0;
  for (let b = 0; b < numBins; b++) {
    if (bins[b]!.vol > maxVol) {
      maxVol = bins[b]!.vol;
      pocIdx = b;
    }
  }
  // Expand 70% value area outward from POC
  let areaVol = bins[pocIdx]!.vol;
  let vaLo = pocIdx;
  let vaHi = pocIdx;
  const target = totalVol * 0.7;
  while (areaVol < target && (vaLo > 0 || vaHi < numBins - 1)) {
    const downVol = vaLo > 0 ? bins[vaLo - 1]!.vol : -1;
    const upVol = vaHi < numBins - 1 ? bins[vaHi + 1]!.vol : -1;
    if (upVol >= downVol && vaHi < numBins - 1) {
      vaHi++;
      areaVol += bins[vaHi]!.vol;
    } else if (vaLo > 0) {
      vaLo--;
      areaVol += bins[vaLo]!.vol;
    } else {
      break;
    }
  }
  const pocBin = bins[pocIdx]!;
  return {
    available: true,
    bins,
    maxVol,
    pocPrice: (pocBin.priceLow + pocBin.priceHigh) / 2,
    vahPrice: bins[vaHi]!.priceHigh,
    valPrice: bins[vaLo]!.priceLow,
  };
}

// --- Non-Repainting Smart Money Concepts (confirmed bars ONLY) ---
export interface SmcSwing {
  idx: number;
  price: number;
  kind: 'HH' | 'HL' | 'LH' | 'LL' | 'H' | 'L';
  isHigh: boolean;
}

export interface SmcBreak {
  fromIdx: number;
  toIdx: number;
  price: number;
  kind: 'BOS' | 'CHoCH';
  bullish: boolean;
}

export interface SmcZone {
  startIdx: number;
  endIdx: number;
  top: number;
  bottom: number;
  kind: 'FVG_BULL' | 'FVG_BEAR' | 'OB_BULL' | 'OB_BEAR';
}

export interface SmcResult {
  swings: SmcSwing[];
  breaks: SmcBreak[];
  fvgs: SmcZone[];
  orderBlocks: SmcZone[];
}

export function computeSmc(candles: readonly CandleRecord[], pivotLen = 3): SmcResult {
  const swings: SmcSwing[] = [];
  const breaks: SmcBreak[] = [];
  const fvgs: SmcZone[] = [];
  const orderBlocks: SmcZone[] = [];
  if (candles.length < pivotLen * 2 + 2) return { swings, breaks, fvgs, orderBlocks };

  let lastSwingHigh: SmcSwing | null = null;
  let lastSwingLow: SmcSwing | null = null;
  let trend: 'bull' | 'bear' | null = null;

  // Strictly confirmed pivots (bar i is only confirmed once bar i + pivotLen closes!)
  for (let i = pivotLen; i < candles.length - pivotLen; i++) {
    const c = candles[i]!;
    let isHigh = true;
    let isLow = true;
    for (let k = i - pivotLen; k <= i + pivotLen; k++) {
      if (k === i) continue;
      if (candles[k]!.high >= c.high) isHigh = false;
      if (candles[k]!.low <= c.low) isLow = false;
    }
    if (isHigh) {
      const kind: SmcSwing['kind'] = !lastSwingHigh ? 'H' : c.high > lastSwingHigh.price ? 'HH' : 'LH';
      const sw: SmcSwing = { idx: i, price: c.high, kind, isHigh: true };
      swings.push(sw);
      lastSwingHigh = sw;
    }
    if (isLow) {
      const kind: SmcSwing['kind'] = !lastSwingLow ? 'L' : c.low < lastSwingLow.price ? 'LL' : 'HL';
      const sw: SmcSwing = { idx: i, price: c.low, kind, isHigh: false };
      swings.push(sw);
      lastSwingLow = sw;
    }
  }

  // Confirmed BOS / CHoCH + Order Blocks
  let hiBroken = new Set<number>();
  let loBroken = new Set<number>();
  let swPtr = 0;
  let curHi: SmcSwing | null = null;
  let curLo: SmcSwing | null = null;
  for (let i = pivotLen * 2; i < candles.length; i++) {
    const confirmedCutoff = i - pivotLen;
    while (swPtr < swings.length && swings[swPtr]!.idx <= confirmedCutoff) {
      const sw = swings[swPtr]!;
      if (sw.isHigh) curHi = sw;
      else curLo = sw;
      swPtr++;
    }
    const c = candles[i]!;
    if (curHi && !hiBroken.has(curHi.idx) && c.close > curHi.price) {
      hiBroken.add(curHi.idx);
      const isChoch = trend === 'bear';
      breaks.push({ fromIdx: curHi.idx, toIdx: i, price: curHi.price, kind: isChoch ? 'CHoCH' : 'BOS', bullish: true });
      trend = 'bull';
      // Last opposite (bearish) candle before break
      for (let j = i - 1; j >= Math.max(0, curHi.idx); j--) {
        if (candles[j]!.close < candles[j]!.open) {
          orderBlocks.push({ startIdx: j, endIdx: candles.length - 1, top: candles[j]!.high, bottom: candles[j]!.low, kind: 'OB_BULL' });
          break;
        }
      }
    }
    if (curLo && !loBroken.has(curLo.idx) && c.close < curLo.price) {
      loBroken.add(curLo.idx);
      const isChoch = trend === 'bull';
      breaks.push({ fromIdx: curLo.idx, toIdx: i, price: curLo.price, kind: isChoch ? 'CHoCH' : 'BOS', bullish: false });
      trend = 'bear';
      for (let j = i - 1; j >= Math.max(0, curLo.idx); j--) {
        if (candles[j]!.close > candles[j]!.open) {
          orderBlocks.push({ startIdx: j, endIdx: candles.length - 1, top: candles[j]!.high, bottom: candles[j]!.low, kind: 'OB_BEAR' });
          break;
        }
      }
    }
  }

  // Confirmed 3-candle Fair Value Gaps (FVG)
  for (let i = 2; i < candles.length; i++) {
    const a = candles[i - 2]!;
    const c = candles[i]!;
    if (c.low > a.high) {
      fvgs.push({ startIdx: i - 1, endIdx: Math.min(candles.length - 1, i + 18), top: c.low, bottom: a.high, kind: 'FVG_BULL' });
    } else if (c.high < a.low) {
      fvgs.push({ startIdx: i - 1, endIdx: Math.min(candles.length - 1, i + 18), top: a.low, bottom: c.high, kind: 'FVG_BEAR' });
    }
  }

  return {
    swings: swings.slice(-40),
    breaks: breaks.slice(-16),
    fvgs: fvgs.slice(-16),
    orderBlocks: orderBlocks.slice(-10),
  };
}
