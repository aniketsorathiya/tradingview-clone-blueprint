import type { PriceBasis } from '../../contracts';

/**
 * TypeScript Dukascopy Forex & Spot Metals Catalog, URL Builder & Timestamp Parser.
 * Mirrors crates/core_backend/src/data_layer/dukascopy_adapter.rs.
 */

export const DUKASCOPY_VENUE = 'dukascopy';

export interface DukascopyInstrument {
  readonly symbol: string;
  readonly priceScale: number;
  readonly defaultBasis: PriceBasis;
  readonly label: string;
}

export const DUKASCOPY_INSTRUMENTS: readonly DukascopyInstrument[] = [
  { symbol: 'XAUUSD', priceScale: 3, defaultBasis: 'bid', label: 'Spot Gold / USD' },
  { symbol: 'XAGUSD', priceScale: 3, defaultBasis: 'bid', label: 'Spot Silver / USD' },
  { symbol: 'EURUSD', priceScale: 5, defaultBasis: 'bid', label: 'Euro / USD' },
  { symbol: 'GBPUSD', priceScale: 5, defaultBasis: 'bid', label: 'British Pound / USD' },
  { symbol: 'USDJPY', priceScale: 3, defaultBasis: 'bid', label: 'USD / Japanese Yen' },
  { symbol: 'GBPJPY', priceScale: 3, defaultBasis: 'bid', label: 'British Pound / JPY' },
  { symbol: 'EURJPY', priceScale: 3, defaultBasis: 'bid', label: 'Euro / JPY' },
  { symbol: 'AUDUSD', priceScale: 5, defaultBasis: 'bid', label: 'Australian Dollar / USD' },
  { symbol: 'USDCAD', priceScale: 5, defaultBasis: 'bid', label: 'USD / Canadian Dollar' },
  { symbol: 'USDCHF', priceScale: 5, defaultBasis: 'bid', label: 'USD / Swiss Franc' },
  { symbol: 'NZDUSD', priceScale: 5, defaultBasis: 'bid', label: 'New Zealand Dollar / USD' },
];

export function normalizeDukascopySymbol(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function dukascopyScaleForSymbol(symbol: string): number {
  const s = normalizeDukascopySymbol(symbol);
  const found = DUKASCOPY_INSTRUMENTS.find((i) => i.symbol === s);
  if (found) return found.priceScale;
  if (s.startsWith('XAU') || s.startsWith('XAG') || s.endsWith('JPY')) return 3;
  return 5;
}

/** Official Dukascopy 1m candle `.bi5` URL (month is strictly 0-indexed: 00=Jan .. 11=Dec). */
export function buildDukascopyCandleUrl(symbol: string, isoDate: string, basis: 'BID' | 'ASK' = 'BID'): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) throw new Error(`Expected YYYY-MM-DD date, got "${isoDate}"`);
  const year = Number(match[1]);
  const month1 = Number(match[2]);
  const day = Number(match[3]);
  if (month1 < 1 || month1 > 12 || day < 1 || day > 31) {
    throw new Error(`Out-of-range calendar date "${isoDate}"`);
  }
  const mm0 = String(month1 - 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const sym = normalizeDukascopySymbol(symbol);
  return `https://datafeed.dukascopy.com/datafeed/${sym}/${year}/${mm0}/${dd}/${basis}_candles_min_1.bi5`;
}

export function buildDukascopyFetchCommand(symbol: string, startIso: string, endIso: string, basis: 'BID' | 'ASK' = 'BID'): string {
  const sym = normalizeDukascopySymbol(symbol);
  return `python3 scripts/fetch_dukascopy.py --symbol ${sym} --start ${startIso} --end ${endIso} --basis ${basis} --out .local_data/${sym}_${basis}_1m.csv`;
}

/** Parses Dukascopy CSV/JForex timestamp `DD.MM.YYYY HH:MM:SS[.SSS][ GMT]` into exact UTC ms. */
export function parseDukascopyGmtTimestampMs(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s*GMT$/i, '').trim();
  const m = cleaned.match(/^(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  const hh = Number(m[4] ?? 0);
  const mm = Number(m[5] ?? 0);
  const ss = Number(m[6] ?? 0);
  const ms = Number((m[7] ?? '0').padEnd(3, '0'));
  if (month < 1 || month > 12 || day < 1 || day > 31 || hh > 23 || mm > 59 || ss > 59) return null;
  return Date.UTC(year, month - 1, day, hh, mm, ss, ms);
}
