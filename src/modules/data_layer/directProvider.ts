import type { PriceBasis, Timeframe } from '../../contracts';

export type DirectProviderId = 'dukascopy' | 'binance_spot' | 'twelvedata' | 'cryptohftdata';

export interface CryptoHftExchangeOption {
  id: string;
  label: string;
  market: 'spot' | 'futures';
}

export const CRYPTOHFTDATA_EXCHANGES: CryptoHftExchangeOption[] = [
  { id: 'binance_spot', label: 'Binance Spot', market: 'spot' },
  { id: 'binance_futures', label: 'Binance Futures', market: 'futures' },
  { id: 'bybit_spot', label: 'Bybit Spot', market: 'spot' },
  { id: 'bybit', label: 'Bybit Futures', market: 'futures' },
  { id: 'okx_spot', label: 'OKX Spot', market: 'spot' },
  { id: 'okx_futures', label: 'OKX Futures', market: 'futures' },
  { id: 'kraken_spot', label: 'Kraken Spot', market: 'spot' },
  { id: 'kraken_derivatives', label: 'Kraken Futures', market: 'futures' },
  { id: 'bitget_spot', label: 'Bitget Spot', market: 'spot' },
  { id: 'bitget_futures', label: 'Bitget Futures', market: 'futures' },
  { id: 'hyperliquid_spot', label: 'Hyperliquid Spot', market: 'spot' },
  { id: 'hyperliquid_futures', label: 'Hyperliquid Futures', market: 'futures' },
  { id: 'lighter', label: 'Lighter Perpetuals', market: 'futures' },
  { id: 'aster_futures', label: 'Aster Futures', market: 'futures' },
];

export interface DirectFetchRequest {
  provider: DirectProviderId;
  symbol: string;
  timeframe: Timeframe;
  basis?: PriceBasis;
  start?: string;
  end?: string;
  limit?: number;
  exchange?: string;
  date?: string;
  startHour?: number;
  hours?: number;
  apiKey?: string;
}

export interface OrderFlowBar {
  utcTs: number;
  buyVol: number;
  sellVol: number;
  delta: number;
  cvd: number;
}

export interface L2Level {
  price: number;
  qty: number;
}

export interface HistoricalOrderBookSnapshot {
  exchange: string;
  symbol: string;
  date: string;
  hour: string;
  snapshotTsUtc: number | null;
  bids: L2Level[];
  asks: L2Level[];
}

export interface DerivativesBundle {
  exchange: string;
  symbol: string;
  dataType: 'mark_price' | 'open_interest' | 'liquidations';
  points: { utcTs: number; value: number; label?: string; side?: string }[];
}

export interface DirectFetchResponse {
  venue: string;
  symbol: string;
  timeframe: Timeframe;
  basis: PriceBasis;
  priceScale?: number;
  rowCount: number;
  tradeCount?: number;
  exchange?: string;
  orderFlow?: OrderFlowBar[];
  skippedDays: string[];
  sourceBatchId: string;
  csv: string;
  requestedStart?: string;
  requestedEnd?: string;
}

export async function fetchHistoricalOrderBook(params: {
  exchange: string;
  symbol: string;
  date?: string;
  hour?: string;
  apiKey?: string;
}): Promise<HistoricalOrderBookSnapshot> {
  const qs = new URLSearchParams({ exchange: params.exchange, symbol: params.symbol });
  if (params.date) qs.set('date', params.date);
  if (params.hour) qs.set('hour', params.hour);
  const headers: Record<string, string> = {};
  if (params.apiKey?.trim()) headers['x-provider-api-key'] = params.apiKey.trim();
  const resp = await fetch(`/api/fetch-orderbook?${qs.toString()}`, { headers });
  const body = (await resp.json()) as HistoricalOrderBookSnapshot & { error?: string };
  if (!resp.ok) throw new Error(body.error ?? `Orderbook fetch failed (HTTP ${resp.status})`);
  return body;
}

export async function fetchHistoricalDerivatives(params: {
  exchange: string;
  symbol: string;
  dataType: 'mark_price' | 'open_interest' | 'liquidations';
  date?: string;
  hour?: string;
  apiKey?: string;
}): Promise<DerivativesBundle> {
  const qs = new URLSearchParams({
    exchange: params.exchange,
    symbol: params.symbol,
    dataType: params.dataType,
  });
  if (params.date) qs.set('date', params.date);
  if (params.hour) qs.set('hour', params.hour);
  const headers: Record<string, string> = {};
  if (params.apiKey?.trim()) headers['x-provider-api-key'] = params.apiKey.trim();
  const resp = await fetch(`/api/fetch-derivatives?${qs.toString()}`, { headers });
  const body = (await resp.json()) as DerivativesBundle & { error?: string };
  if (!resp.ok) throw new Error(body.error ?? `Derivatives fetch failed (HTTP ${resp.status})`);
  return body;
}

/**
 * Fetches real historical OHLCV candles directly from configured data providers
 * (Dukascopy FX/Gold, Binance Crypto, Twelve Data, or CryptoHFTData tick-trade Parquet).
 * API keys are sent via HTTP request header (`x-provider-api-key`) — never in URL query strings.
 */
export async function fetchCandlesDirect(req: DirectFetchRequest): Promise<DirectFetchResponse> {
  const qs = new URLSearchParams({
    provider: req.provider,
    symbol: req.symbol.trim().toUpperCase(),
    timeframe: req.timeframe,
  });
  if (req.basis) qs.set('basis', req.basis);
  if (req.start) qs.set('start', req.start);
  if (req.end) qs.set('end', req.end);
  if (req.limit) qs.set('limit', String(req.limit));
  if (req.exchange) qs.set('exchange', req.exchange);
  if (req.date) qs.set('date', req.date);
  if (req.startHour !== undefined) qs.set('startHour', String(req.startHour));
  if (req.hours !== undefined) qs.set('hours', String(req.hours));

  const headers: Record<string, string> = {};
  if (req.apiKey && req.apiKey.trim().length > 0) {
    headers['x-provider-api-key'] = req.apiKey.trim();
  }

  const resp = await fetch(`/api/fetch-candles?${qs.toString()}`, { headers });
  const rawText = await resp.text();
  let body: (DirectFetchResponse & { error?: string }) | null = null;
  try {
    body = JSON.parse(rawText) as DirectFetchResponse & { error?: string };
  } catch {
    body = null;
  }
  if (!resp.ok || !body) {
    throw new Error(body?.error ?? `Provider request failed (HTTP ${resp.status})${rawText ? `: ${rawText.slice(0, 140)}` : ''}`);
  }
  return body;
}

export interface ProviderStatus {
  twelvedataConfigured: boolean;
  cryptohftdataConfigured: boolean;
}

/**
 * Checks whether optional server-side provider API keys are configured in `.env.local`.
 * Never receives or exposes secret key values to the browser.
 */
export async function fetchProviderStatus(): Promise<ProviderStatus> {
  try {
    const resp = await fetch('/api/provider-status');
    if (!resp.ok) return { twelvedataConfigured: false, cryptohftdataConfigured: false };
    const body = (await resp.json()) as Partial<ProviderStatus>;
    return {
      twelvedataConfigured: Boolean(body.twelvedataConfigured),
      cryptohftdataConfigured: Boolean(body.cryptohftdataConfigured),
    };
  } catch {
    return { twelvedataConfigured: false, cryptohftdataConfigured: false };
  }
}

export function recentClosedUtcWindow(hours = 3): { date: string; startHour: number; hours: number } {
  const safeHours = Math.max(1, Math.min(12, Math.round(hours)));
  // CryptoHFTData publishes each UTC hour ~15m after close; anchor end 2h in the past for reliability.
  const endMs = Date.now() - 2 * 3_600_000;
  const startMs = endMs - (safeHours - 1) * 3_600_000;
  const startD = new Date(startMs);
  return {
    date: startD.toISOString().slice(0, 10),
    startHour: startD.getUTCHours(),
    hours: safeHours,
  };
}

export function recentWeekdayRange(daysBack = 3): { start: string; end: string } {
  const endD = new Date(Date.now() - 86_400_000);
  while (endD.getUTCDay() === 0 || endD.getUTCDay() === 6) {
    endD.setUTCDate(endD.getUTCDate() - 1);
  }
  const startD = new Date(endD.getTime() - (daysBack - 1) * 86_400_000);
  while (startD.getUTCDay() === 0 || startD.getUTCDay() === 6) {
    startD.setUTCDate(startD.getUTCDate() + 1);
  }
  return {
    start: startD.toISOString().slice(0, 10),
    end: endD.toISOString().slice(0, 10),
  };
}
