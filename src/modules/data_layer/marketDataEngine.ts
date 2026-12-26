import type { CalendarSpec, CandleRecord, GapSegment, PriceBasis, QualityFlag, Timeframe, VolumeStatus } from '../../contracts';
import { parseDukascopyGmtTimestampMs } from './dukascopy';

/**
 * TypeScript mirror of crates/core_backend/src/data_layer/
 * Ensures identical DST-aware session calendars, gap detection, exact decimal parsing,
 * and partial_bar HTF aggregation inside the webview as well as headless tests.
 */

export const TIMEFRAME_MS: Readonly<Record<Timeframe, number>> = {
  '1s': 1_000,
  '1m': 60_000,
  '3m': 180_000,
  '5m': 300_000,
  '15m': 900_000,
  '30m': 1_800_000,
  '1h': 3_600_000,
  '2h': 7_200_000,
  '4h': 14_400_000,
  '1d': 86_400_000,
  '1w': 604_800_000,
  '1M': 2_592_000_000,
};

export const CRYPTO_24_7_CALENDAR: CalendarSpec = {
  id: 'crypto_24x7_utc',
  market_class: 'crypto_24_7',
  timezone: 'UTC',
  daily_rollover_hour: 0,
  daily_rollover_minute: 0,
  weekly_open_day: null,
  weekly_open_minute_of_day: null,
  weekly_close_day: null,
  weekly_close_minute_of_day: null,
  holiday_dates_iso: [],
};

export const FX_GOLD_NY_1700_CALENDAR: CalendarSpec = {
  id: 'fx_gold_ny_1700',
  market_class: 'spot_metal_session',
  timezone: 'America/New_York',
  daily_rollover_hour: 17,
  daily_rollover_minute: 0,
  weekly_open_day: 0,
  weekly_open_minute_of_day: 17 * 60,
  weekly_close_day: 5,
  weekly_close_minute_of_day: 17 * 60,
  holiday_dates_iso: ['2026-12-25', '2027-01-01'],
};

function nthWeekdayOfMonth(year: number, month1Based: number, targetSun0: number, n: number): number {
  const firstDow = new Date(Date.UTC(year, month1Based - 1, 1)).getUTCDay();
  const offset = (targetSun0 - firstDow + 7) % 7;
  return 1 + offset + 7 * (n - 1);
}

export function isNyDstUtcMs(utcMs: number): boolean {
  const year = new Date(utcMs).getUTCFullYear();
  const dstStart = Date.UTC(year, 2, nthWeekdayOfMonth(year, 3, 0, 2), 7, 0, 0);
  const dstEnd = Date.UTC(year, 10, nthWeekdayOfMonth(year, 11, 0, 1), 6, 0, 0);
  return utcMs >= dstStart && utcMs < dstEnd;
}

export function isMarketOpenUtc(utcMs: number, cal: CalendarSpec): boolean {
  if (cal.market_class === 'crypto_24_7') return true;
  const offsetMs = (isNyDstUtcMs(utcMs) ? -4 : -5) * 3_600_000;
  const ny = new Date(utcMs + offsetMs);
  const iso = `${ny.getUTCFullYear()}-${String(ny.getUTCMonth() + 1).padStart(2, '0')}-${String(ny.getUTCDate()).padStart(2, '0')}`;
  if (cal.holiday_dates_iso.includes(iso)) return false;

  const dow = ny.getUTCDay();
  const minOfDay = ny.getUTCHours() * 60 + ny.getUTCMinutes();
  const anchorMin = cal.daily_rollover_hour * 60 + cal.daily_rollover_minute;
  if (dow === 6) return false;
  if (dow === 0) return minOfDay >= anchorMin;
  if (dow === 5) return minOfDay < anchorMin;
  return true;
}

export function getDailyBucketStartUtc(utcMs: number, cal: CalendarSpec): number {
  if (cal.market_class === 'crypto_24_7') {
    const dayMs = 86_400_000;
    return Math.floor(utcMs / dayMs) * dayMs;
  }
  const offsetMs = (isNyDstUtcMs(utcMs) ? -4 : -5) * 3_600_000;
  const ny = new Date(utcMs + offsetMs);
  const minOfDay = ny.getUTCHours() * 60 + ny.getUTCMinutes();
  const anchorMin = cal.daily_rollover_hour * 60 + cal.daily_rollover_minute;
  let y = ny.getUTCFullYear();
  let m = ny.getUTCMonth();
  let d = ny.getUTCDate();
  if (minOfDay < anchorMin) {
    const prev = new Date(Date.UTC(y, m, d - 1));
    y = prev.getUTCFullYear();
    m = prev.getUTCMonth();
    d = prev.getUTCDate();
  }
  const asEdt = Date.UTC(y, m, d, cal.daily_rollover_hour, cal.daily_rollover_minute) + 4 * 3_600_000;
  if (isNyDstUtcMs(asEdt)) return asEdt;
  return Date.UTC(y, m, d, cal.daily_rollover_hour, cal.daily_rollover_minute) + 5 * 3_600_000;
}

export function detectGaps(candles: readonly CandleRecord[], cal: CalendarSpec): GapSegment[] {
  if (candles.length < 2) return [];
  const first = candles[0]!;
  const stepMs = TIMEFRAME_MS[first.timeframe];
  const gaps: GapSegment[] = [];

  for (let i = 1; i < candles.length; i++) {
    const prev = candles[i - 1]!;
    const next = candles[i]!;
    const expected = prev.open_time_utc + stepMs;
    if (next.open_time_utc <= expected) continue;

    let t = expected;
    let runStart = t;
    let runKind: GapSegment['kind'] = isMarketOpenUtc(t, cal) ? 'MISSING_DATA_GAP' : 'EXPECTED_CLOSED_SESSION';
    let count = 0;

    while (t < next.open_time_utc) {
      const kind: GapSegment['kind'] = isMarketOpenUtc(t, cal) ? 'MISSING_DATA_GAP' : 'EXPECTED_CLOSED_SESSION';
      if (kind !== runKind && count > 0) {
        gaps.push({
          kind: runKind,
          venue: first.venue,
          symbol: first.symbol,
          timeframe: first.timeframe,
          start_utc: runStart,
          end_utc: t,
          missing_bar_count: count,
          reason:
            runKind === 'EXPECTED_CLOSED_SESSION'
              ? `Scheduled closed session (${cal.id}): ${count} bar(s)`
              : `Missing open-session market data (${cal.id}): ${count} bar(s) absent`,
        });
        runStart = t;
        runKind = kind;
        count = 0;
      }
      count += 1;
      t += stepMs;
    }
    if (count > 0) {
      gaps.push({
        kind: runKind,
        venue: first.venue,
        symbol: first.symbol,
        timeframe: first.timeframe,
        start_utc: runStart,
        end_utc: next.open_time_utc,
        missing_bar_count: count,
        reason:
          runKind === 'EXPECTED_CLOSED_SESSION'
            ? `Scheduled closed session (${cal.id}): ${count} bar(s)`
            : `Missing open-session market data (${cal.id}): ${count} bar(s) absent`,
      });
    }
  }
  return gaps;
}

export function aggregateCandles(
  base: readonly CandleRecord[],
  targetTf: Timeframe,
  cal: CalendarSpec,
): CandleRecord[] {
  if (base.length === 0) return [];
  const firstBase = base[0]!;
  const baseMs = TIMEFRAME_MS[firstBase.timeframe];
  const targetMs = TIMEFRAME_MS[targetTf];
  if (targetMs === baseMs) return [...base];
  if (targetMs < baseMs || targetMs % baseMs !== 0) {
    throw new Error(`Target timeframe ${targetTf} must be a positive integer multiple of ${firstBase.timeframe}`);
  }

  const buckets: { openTs: number; items: CandleRecord[] }[] = [];
  for (const c of base) {
    const bucketOpen =
      targetTf === '1d'
        ? getDailyBucketStartUtc(c.open_time_utc, cal)
        : Math.floor(c.open_time_utc / targetMs) * targetMs;
    const last = buckets[buckets.length - 1];
    if (last && last.openTs === bucketOpen) {
      last.items.push(c);
    } else {
      buckets.push({ openTs: bucketOpen, items: [c] });
    }
  }

  return buckets.map(({ openTs, items }) => {
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const closeTs = openTs + targetMs;
    let expectedOpen = 0;
    for (let t = openTs; t < closeTs; t += baseMs) {
      if (isMarketOpenUtc(t, cal)) expectedOpen += 1;
    }

    let high = first.high;
    let low = first.low;
    let anyMissingVol = false;
    let anyReportedVol = false;
    let volSum = 0;
    let allClosed = true;
    let anyPartial = false;

    for (const c of items) {
      if (c.high > high) high = c.high;
      if (c.low < low) low = c.low;
      if (c.volume_status === 'missing' || c.volume === null) {
        anyMissingVol = true;
      } else if (c.volume_status === 'reported') {
        volSum += c.volume;
        anyReportedVol = true;
      }
      if (!c.is_closed) allClosed = false;
      if (c.quality_flag === 'partial_bar') anyPartial = true;
    }

    const complete = expectedOpen > 0 && items.length === expectedOpen;
    const qualityFlag: QualityFlag =
      !complete || anyPartial || !allClosed
        ? 'partial_bar'
        : items.every((c) => c.quality_flag === 'verified')
          ? 'verified'
          : first.quality_flag;

    const volumeStatus: VolumeStatus = anyMissingVol
      ? 'missing'
      : !anyReportedVol && volSum === 0
        ? 'zero_reported'
        : 'reported';

    return Object.freeze({
      venue: first.venue,
      symbol: first.symbol,
      timeframe: targetTf,
      derived_from: first.timeframe,
      open_time_utc: openTs,
      close_time_utc: closeTs,
      price_basis: first.price_basis,
      price_scale: first.price_scale,
      open: first.open,
      high,
      low,
      close: last.close,
      volume: volumeStatus === 'missing' ? null : volSum,
      volume_status: volumeStatus,
      is_closed: allClosed && complete,
      quality_flag: qualityFlag,
      source_batch_id: first.source_batch_id,
      ingested_at_utc: last.ingested_at_utc,
    });
  });
}

export function parseDecimalToScaled(raw: string, scale: number): number {
  const s = raw.trim();
  if (!s) throw new Error('empty numeric value');
  const neg = s.startsWith('-');
  const body = neg || s.startsWith('+') ? s.slice(1) : s;
  const parts = body.split('.');
  if (parts.length > 2) throw new Error(`invalid decimal "${s}"`);
  const intPart = parts[0] ?? '';
  const fracPart = parts[1] ?? '';
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(fracPart) || (!intPart && !fracPart)) {
    throw new Error(`invalid decimal "${s}"`);
  }
  let frac = fracPart;
  if (frac.length > scale) {
    if (/[^0]/.test(frac.slice(scale))) {
      throw new Error(`precision overflow: "${s}" exceeds configured scale=${scale}`);
    }
    frac = frac.slice(0, scale);
  } else {
    frac = frac.padEnd(scale, '0');
  }
  const num = Number((intPart || '0') + frac);
  if (!Number.isSafeInteger(num)) {
    throw new Error(`safe integer overflow parsing "${s}" at scale=${scale}`);
  }
  return neg ? -num : num;
}

export interface RejectedCsvRow {
  lineNumber: number;
  reason: string;
  rawLine: string;
}

export interface CsvImportResult {
  candles: readonly CandleRecord[];
  gaps: readonly GapSegment[];
  sourceBatchId: string;
  datasetHash: string;
  rejectedRows: readonly RejectedCsvRow[];
  duplicateCount: number;
  outOfOrderCount: number;
}

/** Deterministic FNV-1a 64-bit hex hash (synchronous, browser & Node safe) for fast batch/run IDs. */
export function deterministicHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0xdeadbeef;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `fnv:${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function computeSeriesHash(candles: readonly CandleRecord[]): string {
  let acc = '';
  for (const c of candles) {
    acc += `${c.venue}|${c.symbol}|${c.timeframe}|${c.open_time_utc}|${c.open}|${c.high}|${c.low}|${c.close}|${c.volume ?? 'N'}|${c.is_closed ? 1 : 0};`;
  }
  return deterministicHash(acc);
}

export function parseOhlcvCsv(
  csvText: string,
  opts: {
    venue: string;
    symbol: string;
    timeframe: Timeframe;
    priceBasis: PriceBasis;
    priceScale: number;
    volumeScale: number;
    calendar: CalendarSpec;
  },
): CsvImportResult {
  const stepMs = TIMEFRAME_MS[opts.timeframe];
  const sourceBatchId = `csv_${deterministicHash(csvText)}`;
  const nowMs = Date.now();
  const candles: CandleRecord[] = [];
  const rejectedRows: RejectedCsvRow[] = [];
  let duplicateCount = 0;
  let outOfOrderCount = 0;
  let prevOpen: number | null = null;
  const seenTs = new Set<number>();

  const lines = csvText.split(/\r?\n/);
  const sampleLine = lines.find((l) => l.trim().length > 0) ?? '';
  const delimiter = sampleLine.includes('\t') ? '\t' : sampleLine.includes(';') && !sampleLine.includes(',') ? ';' : ',';
  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const trimmed = lines[idx]!.trim();
    if (!trimmed) continue;
    const cols = trimmed.split(delimiter).map((c) => c.trim().replace(/^["']|["']$/g, ''));
    if (idx === 0 && /[a-zA-Z]/.test(cols[0] ?? '') && Number.isNaN(Date.parse(cols[0] ?? ''))) continue;
    if (cols.length < 5) {
      rejectedRows.push({ lineNumber: lineNo, reason: `Expected >=5 columns, got ${cols.length}`, rawLine: trimmed });
      continue;
    }

    const ts = parseTimestampMs(cols[0]!);
    if (ts === null) {
      rejectedRows.push({ lineNumber: lineNo, reason: `Invalid timestamp "${cols[0]}"`, rawLine: trimmed });
      continue;
    }

    let open: number;
    let high: number;
    let low: number;
    let close: number;
    try {
      open = parseDecimalToScaled(cols[1]!, opts.priceScale);
      high = parseDecimalToScaled(cols[2]!, opts.priceScale);
      low = parseDecimalToScaled(cols[3]!, opts.priceScale);
      close = parseDecimalToScaled(cols[4]!, opts.priceScale);
    } catch (err) {
      rejectedRows.push({
        lineNumber: lineNo,
        reason: err instanceof Error ? err.message : String(err),
        rawLine: trimmed,
      });
      continue;
    }

    if (low > Math.min(open, close) || high < Math.max(open, close)) {
      rejectedRows.push({
        lineNumber: lineNo,
        reason: `OHLC invariant violated (O=${open} H=${high} L=${low} C=${close})`,
        rawLine: trimmed,
      });
      continue;
    }

    let volume: number | null = null;
    let volumeStatus: VolumeStatus = 'missing';
    const vRaw = cols[5];
    if (vRaw !== undefined && vRaw !== '' && vRaw !== 'NA' && vRaw !== 'N/A' && vRaw !== 'null') {
      try {
        const v = parseDecimalToScaled(vRaw, opts.volumeScale);
        if (v < 0) {
          rejectedRows.push({ lineNumber: lineNo, reason: 'Negative volume rejected', rawLine: trimmed });
          continue;
        }
        volume = v;
        volumeStatus = v === 0 ? 'zero_reported' : 'reported';
      } catch (err) {
        rejectedRows.push({
          lineNumber: lineNo,
          reason: err instanceof Error ? err.message : String(err),
          rawLine: trimmed,
        });
        continue;
      }
    }

    if (seenTs.has(ts)) {
      duplicateCount += 1;
      rejectedRows.push({ lineNumber: lineNo, reason: `Duplicate timestamp ${ts}`, rawLine: trimmed });
      continue;
    }
    if (prevOpen !== null && ts < prevOpen) {
      outOfOrderCount += 1;
      rejectedRows.push({ lineNumber: lineNo, reason: `Out-of-order timestamp ${ts} < ${prevOpen}`, rawLine: trimmed });
      continue;
    }

    seenTs.add(ts);
    prevOpen = ts;
    candles.push(
      Object.freeze({
        venue: opts.venue,
        symbol: opts.symbol,
        timeframe: opts.timeframe,
        open_time_utc: ts,
        close_time_utc: ts + stepMs,
        price_basis: opts.priceBasis,
        price_scale: opts.priceScale,
        open,
        high,
        low,
        close,
        volume,
        volume_status: volumeStatus,
        is_closed: true,
        quality_flag: 'unverified_import',
        source_batch_id: sourceBatchId,
        ingested_at_utc: nowMs,
      }),
    );
  }

  return {
    candles,
    gaps: detectGaps(candles, opts.calendar),
    sourceBatchId,
    datasetHash: computeSeriesHash(candles),
    rejectedRows,
    duplicateCount,
    outOfOrderCount,
  };
}

function parseTimestampMs(raw: string): number | null {
  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) return null;
    if (num < 100_000_000_000) return num * 1_000;
    if (num >= 100_000_000_000_000) return Math.floor(num / 1_000);
    return num;
  }
  const duka = parseDukascopyGmtTimestampMs(raw);
  if (duka !== null) return duka;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parsedDay = Date.parse(`${raw}T00:00:00Z`);
    return Number.isNaN(parsedDay) ? null : parsedDay;
  }
  const iso = raw.includes('T') || raw.endsWith('Z') ? raw : `${raw.replace(' ', 'T')}Z`;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? null : parsed;
}

export function calendarForSymbol(symbol: string): CalendarSpec {
  const s = symbol.toUpperCase();
  if (s.includes('BTC') || s.includes('ETH') || s.includes('SOL') || s.endsWith('USDT') || s.endsWith('USDC')) {
    return CRYPTO_24_7_CALENDAR;
  }
  return FX_GOLD_NY_1700_CALENDAR;
}

/** Auto-detects maximum significant decimal places across OHLC columns of a CSV file (capped at 8). */
export function detectDecimalScale(csvText: string): number {
  const lines = csvText.split(/\r?\n/);
  const sampleLine = lines.find((l) => l.trim().length > 0) ?? '';
  const delimiter = sampleLine.includes('\t') ? '\t' : sampleLine.includes(';') && !sampleLine.includes(',') ? ';' : ',';
  let maxScale = 2;
  const limit = Math.min(lines.length, 200);
  for (let i = 0; i < limit; i++) {
    const raw = lines[i]!.trim();
    if (!raw) continue;
    const cols = raw.split(delimiter).map((c) => c.trim().replace(/^["']|["']$/g, ''));
    if (cols.length < 5) continue;
    for (let k = 1; k <= 4; k++) {
      const val = cols[k]!;
      const m = val.match(/^-?\d+\.(\d+)$/);
      if (m) {
        const trimmed = m[1]!.replace(/0+$/, '');
        if (trimmed.length > maxScale) maxScale = trimmed.length;
      }
    }
  }
  return Math.min(8, maxScale);
}

/** Auto-detects maximum significant decimal places in optional volume column (handles Dukascopy 0.14, 0.01). */
export function detectVolumeScale(csvText: string): number {
  const lines = csvText.split(/\r?\n/);
  const sampleLine = lines.find((l) => l.trim().length > 0) ?? '';
  const delimiter = sampleLine.includes('\t') ? '\t' : sampleLine.includes(';') && !sampleLine.includes(',') ? ';' : ',';
  let maxScale = 0;
  const limit = Math.min(lines.length, 200);
  for (let i = 0; i < limit; i++) {
    const raw = lines[i]!.trim();
    if (!raw) continue;
    const cols = raw.split(delimiter).map((c) => c.trim().replace(/^["']|["']$/g, ''));
    const vol = cols[5];
    if (!vol) continue;
    const m = vol.match(/^\d+\.(\d+)$/);
    if (m) {
      const trimmed = m[1]!.replace(/0+$/, '');
      if (trimmed.length > maxScale) maxScale = trimmed.length;
    }
  }
  return Math.min(8, maxScale);
}
