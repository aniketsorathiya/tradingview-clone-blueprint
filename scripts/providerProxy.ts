import { execFile } from 'node:child_process';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { promisify } from 'node:util';
import { parquetReadObjects } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import type { Plugin } from 'vite';

const execFileAsync = promisify(execFile);

const ALLOWED_PROVIDERS = new Set(['dukascopy', 'binance_spot', 'twelvedata', 'cryptohftdata']);
const ALLOWED_TFS = new Set(['1m', '5m', '15m', '1h', '4h', '1d']);
const SYMBOL_RE = /^[A-Za-z0-9/._:-]{2,24}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const TWELVEDATA_INTERVAL: Record<string, string> = {
  '1m': '1min',
  '5m': '5min',
  '15m': '15min',
  '1h': '1h',
  '4h': '4h',
  '1d': '1day',
};

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function dayDiffInclusive(startIso: string, endIso: string): number {
  const s = Date.parse(`${startIso}T00:00:00Z`);
  const e = Date.parse(`${endIso}T00:00:00Z`);
  if (Number.isNaN(s) || Number.isNaN(e) || e < s) return -1;
  return Math.floor((e - s) / 86_400_000) + 1;
}

function defaultRecentDateRange(): { start: string; end: string } {
  // Default to the most recent completed weekday range (up to 3 days ending yesterday UTC)
  const endD = new Date(Date.now() - 86_400_000);
  while (endD.getUTCDay() === 0 || endD.getUTCDay() === 6) {
    endD.setUTCDate(endD.getUTCDate() - 1);
  }
  const startD = new Date(endD.getTime() - 2 * 86_400_000);
  while (startD.getUTCDay() === 0 || startD.getUTCDay() === 6) {
    startD.setUTCDate(startD.getUTCDate() + 1);
  }
  return {
    start: startD.toISOString().slice(0, 10),
    end: endD.toISOString().slice(0, 10),
  };
}

async function handleDukascopy(url: URL, res: ServerResponse) {
  const rawSym = (url.searchParams.get('symbol') ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!SYMBOL_RE.test(rawSym)) return sendJson(res, 400, { error: 'Invalid Dukascopy symbol.' });

  const basis = (url.searchParams.get('basis') ?? 'bid').toUpperCase() === 'ASK' ? 'ASK' : 'BID';
  const defaults = defaultRecentDateRange();
  const start = url.searchParams.get('start') || defaults.start;
  const end = url.searchParams.get('end') || defaults.end;
  if (!ISO_DATE_RE.test(start) || !ISO_DATE_RE.test(end)) {
    return sendJson(res, 400, { error: 'Dates must be YYYY-MM-DD.' });
  }
  const days = dayDiffInclusive(start, end);
  if (days < 1 || days > 14) {
    return sendJson(res, 400, { error: `Select a date range between 1 and 14 days (got ${days}).` });
  }

  const scriptPath = path.resolve(process.cwd(), 'scripts/fetch_dukascopy.py');
  try {
    const { stdout } = await execFileAsync(
      'python3',
      [scriptPath, '--symbol', rawSym, '--start', start, '--end', end, '--basis', basis, '--json'],
      { timeout: 25_000, maxBuffer: 64 * 1024 * 1024 },
    );
    const payload = JSON.parse(stdout) as Record<string, unknown>;
    sendJson(res, 200, { ...payload, requestedStart: start, requestedEnd: end });
  } catch (err) {
    const msg =
      (err as { stderr?: string }).stderr?.trim() ||
      (err instanceof Error ? err.message : String(err));
    sendJson(res, 502, { error: `Dukascopy fetch failed (zero invented data): ${msg}` });
  }
}

async function handleBinance(url: URL, req: IncomingMessage, res: ServerResponse) {
  const sym = (url.searchParams.get('symbol') ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!SYMBOL_RE.test(sym)) return sendJson(res, 400, { error: 'Invalid Binance symbol.' });

  const tf = url.searchParams.get('timeframe') ?? '15m';
  if (!ALLOWED_TFS.has(tf)) return sendJson(res, 400, { error: `Unsupported timeframe '${tf}'.` });

  const limitRaw = Number(url.searchParams.get('limit') ?? 500);
  const limit = Number.isFinite(limitRaw) ? Math.max(10, Math.min(1000, Math.round(limitRaw))) : 500;

  const headers: Record<string, string> = { 'User-Agent': 'MeridianChart/0.1' };
  const apiKey = req.headers['x-provider-api-key'];
  if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
    headers['X-MBX-APIKEY'] = apiKey.trim();
  }

  // Try official Binance public market-data vision endpoint first (no geo-restriction), fallback to api.binance.com.
  const endpoints = [
    `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(tf)}&limit=${limit}`,
    `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(tf)}&limit=${limit}`,
  ];

  let lastErr = 'Unknown error';
  for (const endpoint of endpoints) {
    try {
      const resp = await fetch(endpoint, { headers, signal: AbortSignal.timeout(15_000) });
      if (!resp.ok) {
        const text = await resp.text();
        lastErr = `HTTP ${resp.status}: ${text.slice(0, 200)}`;
        continue;
      }
      const klines = (await resp.json()) as unknown[][];
      if (!Array.isArray(klines) || klines.length === 0) {
        return sendJson(res, 502, { error: `Binance returned 0 bars for ${sym} (${tf}).` });
      }
      const lines = ['time,open,high,low,close,volume'];
      for (const k of klines) {
        const tsMs = Number(k[0]);
        lines.push(`${tsMs},${k[1]},${k[2]},${k[3]},${k[4]},${k[5]}`);
      }
      return sendJson(res, 200, {
        venue: 'binance_spot',
        symbol: sym,
        timeframe: tf,
        basis: 'last',
        rowCount: klines.length,
        skippedDays: [],
        sourceBatchId: `binance_api:${sym}:${tf}:${Date.now()}`,
        csv: lines.join('\n') + '\n',
      });
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }
  sendJson(res, 502, { error: `Binance fetch failed (zero invented data): ${lastErr}` });
}

export interface ProviderProxyOptions {
  twelvedataApiKey?: string | undefined;
  cryptohftdataApiKey?: string | undefined;
  telegramBotToken?: string | undefined;
  telegramChatId?: string | undefined;
  discordWebhookUrl?: string | undefined;
}

const TD_FX_METAL_CODES = new Set([
  'XAU', 'XAG', 'XPT', 'XPD',
  'EUR', 'GBP', 'USD', 'JPY', 'CHF', 'AUD', 'NZD', 'CAD',
]);
const TD_CRYPTO_BASES = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'LTC'];
const TD_CRYPTO_QUOTES = ['USDT', 'USDC', 'USD', 'EUR', 'GBP'];

function normalizeTwelveDataSymbol(raw: string): string {
  const s = raw.trim().toUpperCase();
  if (s.includes('/')) return s;
  if (s.length === 6) {
    const base = s.slice(0, 3);
    const quote = s.slice(3, 6);
    if (TD_FX_METAL_CODES.has(base) && TD_FX_METAL_CODES.has(quote)) {
      return `${base}/${quote}`;
    }
  }
  for (const base of TD_CRYPTO_BASES) {
    if (!s.startsWith(base)) continue;
    const rest = s.slice(base.length);
    if (TD_CRYPTO_QUOTES.includes(rest)) {
      // Twelve Data spot crypto uses slash pairs (e.g. BTC/USD, ETH/USD).
      return `${base}/${rest === 'USDT' || rest === 'USDC' ? 'USD' : rest}`;
    }
  }
  return s;
}

function detectPriceScaleFromRows(
  rows: Array<{ open: string; high: string; low: string; close: string }>,
): number {
  let maxDecimals = 2;
  for (const row of rows) {
    for (const v of [row.open, row.high, row.low, row.close]) {
      const dot = v.indexOf('.');
      if (dot >= 0) {
        const dec = v.slice(dot + 1).replace(/0+$/, '').length;
        if (dec > maxDecimals) maxDecimals = dec;
      }
    }
  }
  return Math.min(Math.max(maxDecimals, 2), 6);
}

function scrubSecret(msg: string, secret: string): string {
  if (!secret) return msg;
  return msg.split(secret).join('[REDACTED]');
}

async function handleTwelveData(
  url: URL,
  req: IncomingMessage,
  res: ServerResponse,
  serverApiKey: string,
) {
  const rawSym = (url.searchParams.get('symbol') ?? '').trim().toUpperCase();
  if (!SYMBOL_RE.test(rawSym)) {
    return sendJson(res, 400, { error: 'Invalid Twelve Data symbol (e.g., XAU/USD, EUR/USD, BTC/USD, AAPL).' });
  }
  const sym = normalizeTwelveDataSymbol(rawSym);

  const tf = url.searchParams.get('timeframe') ?? '15m';
  const interval = TWELVEDATA_INTERVAL[tf];
  if (!interval) return sendJson(res, 400, { error: `Unsupported timeframe '${tf}'.` });

  const headerKey = typeof req.headers['x-provider-api-key'] === 'string' ? req.headers['x-provider-api-key'].trim() : '';
  const apiKey = headerKey || serverApiKey;
  if (!apiKey) {
    return sendJson(res, 401, {
      error: 'Twelve Data requires an API key. Set TWELVEDATA_API_KEY in .env.local or enter it in the API Key field.',
    });
  }

  const limitRaw = Number(url.searchParams.get('limit') ?? 500);
  const outputsize = Number.isFinite(limitRaw) ? Math.max(10, Math.min(5000, Math.round(limitRaw))) : 500;
  const endpoint = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(sym)}&interval=${encodeURIComponent(interval)}&outputsize=${outputsize}&timezone=UTC&apikey=${encodeURIComponent(apiKey)}`;

  try {
    const resp = await fetch(endpoint, { signal: AbortSignal.timeout(20_000) });
    const data = (await resp.json()) as {
      status?: string;
      message?: string;
      values?: Array<{ datetime: string; open: string; high: string; low: string; close: string; volume?: string }>;
    };
    if (!resp.ok || data.status === 'error' || !Array.isArray(data.values) || data.values.length === 0) {
      const safeMsg = scrubSecret(data.message ?? `HTTP ${resp.status}`, apiKey);
      return sendJson(res, 502, { error: `Twelve Data error (${sym}): ${safeMsg}` });
    }
    // Twelve Data returns newest-first — sort strictly ascending (oldest-first) for our monotonic validator!
    const ordered = [...data.values].reverse();
    const lines = ['time,open,high,low,close,volume'];
    for (const v of ordered) {
      lines.push(`${v.datetime},${v.open},${v.high},${v.low},${v.close},${v.volume ?? ''}`);
    }
    const priceScale = detectPriceScaleFromRows(ordered);
    sendJson(res, 200, {
      venue: 'twelvedata',
      symbol: sym.replace('/', ''),
      timeframe: tf,
      basis: 'mid',
      priceScale,
      rowCount: ordered.length,
      skippedDays: [],
      sourceBatchId: `twelvedata_api:${sym}:${tf}:${Date.now()}`,
      csv: lines.join('\n') + '\n',
    });
  } catch (err) {
    const safeMsg = scrubSecret(err instanceof Error ? err.message : String(err), apiKey);
    sendJson(res, 502, { error: `Twelve Data fetch failed (zero invented data): ${safeMsg}` });
  }
}

const CHD_EXCHANGES = new Set([
  'binance_spot',
  'binance_futures',
  'bybit_spot',
  'bybit',
  'okx_spot',
  'okx_futures',
  'kraken_spot',
  'kraken_derivatives',
  'bitget_spot',
  'bitget_futures',
  'hyperliquid_spot',
  'hyperliquid_futures',
  'lighter',
  'aster_futures',
]);

const CHD_TF_MS: Record<string, number> = {
  '1m': 60_000,
  '5m': 300_000,
  '15m': 900_000,
  '1h': 3_600_000,
};

interface ChdTradeRow {
  trade_time?: bigint | number | null;
  event_time?: bigint | number | null;
  trade_id?: bigint | number | string | null;
  price?: string | number | null;
  quantity?: string | number | null;
  is_buyer_maker?: boolean | null;
  order_type?: string | null;
}

function defaultChdHours(hours: number): Array<{ date: string; hour: string }> {
  const endMs = Date.now() - 2 * 3_600_000;
  const startMs = endMs - (hours - 1) * 3_600_000;
  const slots: Array<{ date: string; hour: string }> = [];
  for (let i = 0; i < hours; i++) {
    const d = new Date(startMs + i * 3_600_000);
    slots.push({
      date: d.toISOString().slice(0, 10),
      hour: String(d.getUTCHours()).padStart(2, '0'),
    });
  }
  return slots;
}

function formatTrimmedDecimal(n: number, maxDecimals: number): string {
  return n.toFixed(maxDecimals).replace(/\.?0+$/, '');
}

async function handleCryptoHftData(
  url: URL,
  req: IncomingMessage,
  res: ServerResponse,
  serverApiKey: string,
) {
  const exchange = (url.searchParams.get('exchange') ?? 'binance_spot').trim().toLowerCase();
  if (!CHD_EXCHANGES.has(exchange)) {
    return sendJson(res, 400, { error: `Unsupported CryptoHFTData exchange '${exchange}'.` });
  }

  const rawSym = (url.searchParams.get('symbol') ?? '').trim();
  if (!SYMBOL_RE.test(rawSym) || rawSym.includes('/')) {
    return sendJson(res, 400, { error: 'Invalid CryptoHFTData symbol (e.g., BTCUSDT, ETHUSDT, SOLUSDT, BTC, BTC-USDT-SWAP).' });
  }
  // Keep builder-dex mixed case if colon present (e.g. Hyperliquid xyz:XYZ100), otherwise uppercase.
  const sym = rawSym.includes(':') ? rawSym : rawSym.toUpperCase();

  const tf = url.searchParams.get('timeframe') ?? '1m';
  const tfMs = CHD_TF_MS[tf];
  if (!tfMs) {
    return sendJson(res, 400, { error: `CryptoHFTData tick aggregation supports 1m, 5m, 15m, 1h (got '${tf}').` });
  }

  const hoursRaw = Number(url.searchParams.get('hours') ?? 3);
  const hours = Number.isFinite(hoursRaw) ? Math.max(1, Math.min(12, Math.round(hoursRaw))) : 3;

  const dateParam = url.searchParams.get('date') ?? '';
  const startHourParam = url.searchParams.get('startHour');
  let slots: Array<{ date: string; hour: string }>;
  if (dateParam) {
    if (!ISO_DATE_RE.test(dateParam)) {
      return sendJson(res, 400, { error: 'Date must be YYYY-MM-DD (UTC).' });
    }
    const shRaw = startHourParam !== null ? Number(startHourParam) : 0;
    const startHour = Number.isFinite(shRaw) ? Math.max(0, Math.min(23, Math.round(shRaw))) : 0;
    const startMs = Date.parse(`${dateParam}T${String(startHour).padStart(2, '0')}:00:00Z`);
    if (Number.isNaN(startMs)) {
      return sendJson(res, 400, { error: 'Invalid UTC date/hour.' });
    }
    slots = [];
    for (let i = 0; i < hours; i++) {
      const d = new Date(startMs + i * 3_600_000);
      slots.push({
        date: d.toISOString().slice(0, 10),
        hour: String(d.getUTCHours()).padStart(2, '0'),
      });
    }
  } else {
    slots = defaultChdHours(hours);
  }

  const headerKey = typeof req.headers['x-provider-api-key'] === 'string' ? req.headers['x-provider-api-key'].trim() : '';
  const apiKey = headerKey || serverApiKey;
  const headers: Record<string, string> = { 'User-Agent': 'MeridianChart/0.1' };
  if (apiKey) headers['X-API-Key'] = apiKey;

  const skippedHours: string[] = [];
  const dedup = new Set<string>();
  const trades: Array<{ t: number; id: string; price: number; priceStr: string; qty: number }> = [];
  let maxDecimals = 2;
  let lastErr = '';
  let fetchedHours = 0;

  // Fetch up to 3 hourly Parquet files concurrently to stay responsive without spiking memory.
  for (let i = 0; i < slots.length; i += 3) {
    const batch = slots.slice(i, i + 3);
    const results = await Promise.all(
      batch.map(async (slot) => {
        const fileKey = `${exchange}/${slot.date}/${slot.hour}/${sym}_trades.parquet`;
        const endpoint = `https://api.cryptohftdata.com/v1/download?file=${encodeURIComponent(fileKey)}`;
        try {
          const resp = await fetch(endpoint, { headers, signal: AbortSignal.timeout(25_000) });
          if (resp.status === 404) {
            return { slot, status: 'missing' as const, err: '' };
          }
          if (!resp.ok) {
            const text = await resp.text();
            return { slot, status: 'error' as const, err: scrubSecret(`HTTP ${resp.status}: ${text.slice(0, 200)}`, apiKey) };
          }
          const ab = await resp.arrayBuffer();
          const rows = (await parquetReadObjects({
            file: ab,
            compressors,
            columns: ['trade_time', 'event_time', 'trade_id', 'price', 'quantity', 'is_buyer_maker', 'order_type'],
          })) as ChdTradeRow[];
          return { slot, status: 'ok' as const, rows };
        } catch (err) {
          return {
            slot,
            status: 'error' as const,
            err: scrubSecret(err instanceof Error ? err.message : String(err), apiKey),
          };
        }
      }),
    );

    for (const r of results) {
      if (r.status === 'missing') {
        skippedHours.push(`${r.slot.date}T${r.slot.hour}Z`);
        continue;
      }
      if (r.status === 'error') {
        lastErr = r.err;
        skippedHours.push(`${r.slot.date}T${r.slot.hour}Z`);
        continue;
      }
      fetchedHours++;
      for (const row of r.rows) {
        if (row.order_type === 'NA') continue;
        const rawT = row.trade_time ?? row.event_time;
        if (rawT === null || rawT === undefined) continue;
        const t = Number(rawT);
        if (!Number.isFinite(t) || t <= 0) continue;
        const pStr = typeof row.price === 'string' ? row.price.trim() : String(row.price ?? '');
        const p = Number(pStr);
        if (!Number.isFinite(p) || p <= 0) continue;
        const q = Number(row.quantity ?? 0);
        if (!Number.isFinite(q) || q < 0) continue;
        const idStr = row.trade_id !== null && row.trade_id !== undefined ? String(row.trade_id) : '';
        if (idStr) {
          const dk = `${t}:${idStr}`;
          if (dedup.has(dk)) continue;
          dedup.add(dk);
        }
        const dot = pStr.indexOf('.');
        if (dot >= 0) {
          const dec = pStr.slice(dot + 1).replace(/0+$/, '').length;
          if (dec > maxDecimals) maxDecimals = dec;
        }
        // is_buyer_maker === true means seller was aggressor; false means buyer was aggressor.
        const isSellAgg = row.is_buyer_maker === true;
        trades.push({ t, id: idStr, price: p, priceStr: pStr, qty: q, isSellAgg } as { t: number; id: string; price: number; priceStr: string; qty: number });
      }
    }
  }

  if (trades.length === 0) {
    const reason =
      lastErr ||
      (fetchedHours === 0
        ? `No archived Parquet files found for ${exchange} ${sym} in requested UTC window (${skippedHours.join(', ')}).`
        : `Zero valid market trades found for ${exchange} ${sym}.`);
    return sendJson(res, 502, { error: `CryptoHFTData fetch failed (zero invented data): ${reason}` });
  }

  trades.sort((a, b) => (a.t !== b.t ? a.t - b.t : a.id.localeCompare(b.id)));

  const priceScale = Math.min(Math.max(maxDecimals, 2), 6);
  const buckets = new Map<number, { o: string; h: number; hStr: string; l: number; lStr: string; c: string; v: number; buyVol: number; sellVol: number }>();

  for (const tr of trades as Array<{ t: number; id: string; price: number; priceStr: string; qty: number; isSellAgg?: boolean }>) {
    const bucketTs = Math.floor(tr.t / tfMs) * tfMs;
    const buyAdd = tr.isSellAgg ? 0 : tr.qty;
    const sellAdd = tr.isSellAgg ? tr.qty : 0;
    const cur = buckets.get(bucketTs);
    if (!cur) {
      buckets.set(bucketTs, {
        o: tr.priceStr,
        h: tr.price,
        hStr: tr.priceStr,
        l: tr.price,
        lStr: tr.priceStr,
        c: tr.priceStr,
        v: tr.qty,
        buyVol: buyAdd,
        sellVol: sellAdd,
      });
    } else {
      if (tr.price > cur.h) {
        cur.h = tr.price;
        cur.hStr = tr.priceStr;
      }
      if (tr.price < cur.l) {
        cur.l = tr.price;
        cur.lStr = tr.priceStr;
      }
      cur.c = tr.priceStr;
      cur.v += tr.qty;
      cur.buyVol += buyAdd;
      cur.sellVol += sellAdd;
    }
  }

  const orderedKeys = [...buckets.keys()].sort((a, b) => a - b);
  const lines = ['time,open,high,low,close,volume'];
  const orderFlow: Array<{ utcTs: number; buyVol: number; sellVol: number; delta: number; cvd: number }> = [];
  let runningCvd = 0;
  for (const ts of orderedKeys) {
    const b = buckets.get(ts)!;
    const trimPrice = (s: string) => {
      const n = Number(s);
      return Number.isFinite(n) ? formatTrimmedDecimal(n, priceScale) : s;
    };
    lines.push(`${ts},${trimPrice(b.o)},${trimPrice(b.hStr)},${trimPrice(b.lStr)},${trimPrice(b.c)},${formatTrimmedDecimal(b.v, 8)}`);
    const delta = b.buyVol - b.sellVol;
    runningCvd += delta;
    orderFlow.push({
      utcTs: ts,
      buyVol: Math.round(b.buyVol * 1e6) / 1e6,
      sellVol: Math.round(b.sellVol * 1e6) / 1e6,
      delta: Math.round(delta * 1e6) / 1e6,
      cvd: Math.round(runningCvd * 1e6) / 1e6,
    });
  }

  sendJson(res, 200, {
    venue: 'cryptohftdata',
    symbol: sym,
    timeframe: tf,
    basis: 'last',
    priceScale,
    rowCount: orderedKeys.length,
    tradeCount: trades.length,
    exchange,
    orderFlow,
    skippedDays: skippedHours,
    sourceBatchId: `cryptohftdata:${exchange}:${sym}:${tf}:${Date.now()}`,
    csv: lines.join('\n') + '\n',
  });
}

async function handleCryptoHftOrderBook(
  url: URL,
  req: IncomingMessage,
  res: ServerResponse,
  serverApiKey: string,
) {
  const exchange = (url.searchParams.get('exchange') ?? 'binance_spot').trim().toLowerCase();
  if (!CHD_EXCHANGES.has(exchange)) return sendJson(res, 400, { error: `Unsupported exchange '${exchange}'.` });
  const rawSym = (url.searchParams.get('symbol') ?? '').trim();
  if (!SYMBOL_RE.test(rawSym) || rawSym.includes('/')) return sendJson(res, 400, { error: 'Invalid symbol.' });
  const sym = rawSym.includes(':') ? rawSym : rawSym.toUpperCase();
  const def = defaultChdHours(1)[0]!;
  const date = url.searchParams.get('date') || def.date;
  const hour = (url.searchParams.get('hour') ?? def.hour).padStart(2, '0');
  if (!ISO_DATE_RE.test(date) || !/^\d{2}$/.test(hour)) return sendJson(res, 400, { error: 'Invalid date/hour.' });

  const headerKey = typeof req.headers['x-provider-api-key'] === 'string' ? req.headers['x-provider-api-key'].trim() : '';
  const apiKey = headerKey || serverApiKey;
  const headers: Record<string, string> = { 'User-Agent': 'MeridianChart/0.1' };
  if (apiKey) headers['X-API-Key'] = apiKey;

  const fileKey = `${exchange}/${date}/${hour}/${sym}_orderbook.parquet`;
  try {
    const resp = await fetch(`https://api.cryptohftdata.com/v1/download?file=${encodeURIComponent(fileKey)}`, {
      headers,
      signal: AbortSignal.timeout(25_000),
    });
    if (!resp.ok) {
      return sendJson(res, resp.status === 404 ? 404 : 502, {
        error: `CryptoHFTData L2 snapshot unavailable (${exchange} ${sym} ${date}T${hour}Z: HTTP ${resp.status}).`,
      });
    }
    const ab = await resp.arrayBuffer();
    const bidsMap = new Map<number, number>();
    const asksMap = new Map<number, number>();
    let snapshotTsUtc: number | null = null;
    let sawSnapshot = false;
    let finishedSnapshot = false;
    const chunkSize = 50_000;
    for (let start = 0; start < 250_000 && !finishedSnapshot; start += chunkSize) {
      const rows = (await parquetReadObjects({
        file: ab,
        compressors,
        columns: ['event_time', 'event_type', 'side', 'price', 'quantity'],
        rowStart: start,
        rowEnd: start + chunkSize,
      })) as Array<{ event_time?: bigint | number; event_type?: string; side?: string; price?: string | number; quantity?: string | number }>;
      if (rows.length === 0) break;
      for (const r of rows) {
        if (r.event_type === 'snapshot') {
          sawSnapshot = true;
        } else if (sawSnapshot && bidsMap.size > 0 && asksMap.size > 0) {
          finishedSnapshot = true;
          break;
        }
        if (r.side === 'noop') continue;
        const p = Number(r.price);
        const q = Number(r.quantity);
        if (!Number.isFinite(p) || p <= 0 || !Number.isFinite(q) || q < 0) continue;
        if (r.event_time) snapshotTsUtc = Number(r.event_time);
        const target = r.side === 'bid' ? bidsMap : r.side === 'ask' ? asksMap : null;
        if (!target) continue;
        if (q === 0) target.delete(p);
        else target.set(p, q);
      }
      if (rows.length < chunkSize) break;
    }
    const bids = [...bidsMap.entries()].sort((a, b) => b[0] - a[0]).slice(0, 15).map(([price, qty]) => ({ price, qty }));
    const asks = [...asksMap.entries()].sort((a, b) => a[0] - b[0]).slice(0, 15).map(([price, qty]) => ({ price, qty }));
    sendJson(res, 200, { exchange, symbol: sym, date, hour, snapshotTsUtc, bids, asks });
  } catch (err) {
    sendJson(res, 502, { error: `L2 fetch failed: ${scrubSecret(err instanceof Error ? err.message : String(err), apiKey)}` });
  }
}

async function handleCryptoHftDerivatives(
  url: URL,
  req: IncomingMessage,
  res: ServerResponse,
  serverApiKey: string,
) {
  const exchange = (url.searchParams.get('exchange') ?? 'binance_futures').trim().toLowerCase();
  if (!CHD_EXCHANGES.has(exchange)) return sendJson(res, 400, { error: `Unsupported exchange '${exchange}'.` });
  const rawSym = (url.searchParams.get('symbol') ?? '').trim();
  if (!SYMBOL_RE.test(rawSym) || rawSym.includes('/')) return sendJson(res, 400, { error: 'Invalid symbol.' });
  const sym = rawSym.includes(':') ? rawSym : rawSym.toUpperCase();
  const dataType = url.searchParams.get('dataType') ?? 'mark_price';
  if (!['mark_price', 'open_interest', 'liquidations'].includes(dataType)) {
    return sendJson(res, 400, { error: "dataType must be 'mark_price', 'open_interest', or 'liquidations'." });
  }
  const def = defaultChdHours(1)[0]!;
  const date = url.searchParams.get('date') || def.date;
  const hour = (url.searchParams.get('hour') ?? def.hour).padStart(2, '0');

  const headerKey = typeof req.headers['x-provider-api-key'] === 'string' ? req.headers['x-provider-api-key'].trim() : '';
  const apiKey = headerKey || serverApiKey;
  const headers: Record<string, string> = { 'User-Agent': 'MeridianChart/0.1' };
  if (apiKey) headers['X-API-Key'] = apiKey;

  const fileKey = `${exchange}/${date}/${hour}/${sym}_${dataType}.parquet`;
  try {
    const resp = await fetch(`https://api.cryptohftdata.com/v1/download?file=${encodeURIComponent(fileKey)}`, {
      headers,
      signal: AbortSignal.timeout(25_000),
    });
    if (!resp.ok) {
      return sendJson(res, resp.status === 404 ? 404 : 502, {
        error: `CryptoHFTData ${dataType} unavailable (${exchange} ${sym} ${date}T${hour}Z: HTTP ${resp.status}).`,
      });
    }
    const ab = await resp.arrayBuffer();
    const rows = (await parquetReadObjects({
      file: ab,
      compressors,
      rowEnd: 1000,
    })) as Record<string, unknown>[];

    const points: Array<{ utcTs: number; value: number; label?: string; side?: string }> = [];
    for (const r of rows) {
      const ts = Number(r.event_time ?? r.timestamp ?? r.trade_time ?? 0);
      if (!Number.isFinite(ts) || ts <= 0) continue;
      if (dataType === 'mark_price') {
        const val = Number(r.funding_rate ?? 0);
        if (Number.isFinite(val)) points.push({ utcTs: ts, value: val * 100, label: 'Funding %' });
      } else if (dataType === 'open_interest') {
        const val = Number(r.sum_open_interest ?? r.open_interest ?? 0);
        if (Number.isFinite(val)) points.push({ utcTs: ts, value: val, label: 'OI' });
      } else {
        const val = Number(r.price ?? 0);
        const side = String(r.side ?? '');
        if (Number.isFinite(val) && val > 0) points.push({ utcTs: ts, value: val, side, label: `LIQ ${side}` });
      }
    }
    sendJson(res, 200, { exchange, symbol: sym, dataType, points });
  } catch (err) {
    sendJson(res, 502, { error: `Derivatives fetch failed: ${scrubSecret(err instanceof Error ? err.message : String(err), apiKey)}` });
  }
}

export function meridianProviderProxy(options: ProviderProxyOptions = {}): Plugin {
  const serverTwelveDataKey = (options.twelvedataApiKey ?? process.env.TWELVEDATA_API_KEY ?? '').trim();
  const serverCryptoHftKey = (options.cryptohftdataApiKey ?? process.env.CRYPTOHFTDATA_API_KEY ?? '').trim();
  const telegramBotToken = (options.telegramBotToken ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const telegramChatId = (options.telegramChatId ?? process.env.TELEGRAM_CHAT_ID ?? '').trim();
  const discordWebhookUrl = (options.discordWebhookUrl ?? process.env.DISCORD_WEBHOOK_URL ?? '').trim();

  const candleCache = new Map<string, { expiresAt: number; payload: string }>();
  const CACHE_TTL_MS = 60_000;

  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const reqUrl = req.url ?? '';
    if (reqUrl.startsWith('/api/provider-status')) {
      sendJson(res, 200, {
        twelvedataConfigured: serverTwelveDataKey.length > 0,
        cryptohftdataConfigured: serverCryptoHftKey.length > 0,
        telegramConfigured: telegramBotToken.length > 0 && telegramChatId.length > 0,
        discordConfigured: discordWebhookUrl.length > 0,
      });
      return;
    }
    if (reqUrl.startsWith('/api/webhook-status')) {
      sendJson(res, 200, {
        telegramConfigured: telegramBotToken.length > 0 && telegramChatId.length > 0,
        discordConfigured: discordWebhookUrl.length > 0,
      });
      return;
    }
    if (reqUrl.startsWith('/api/send-alert-webhook') && req.method === 'POST') {
      let rawBody = '';
      req.on('data', (chunk) => {
        rawBody += String(chunk);
        if (rawBody.length > 8192) req.destroy();
      });
      req.on('end', () => {
        void (async () => {
          let message = 'Meridian Chart Alert';
          try {
            const parsed = JSON.parse(rawBody || '{}') as { message?: string };
            if (typeof parsed.message === 'string' && parsed.message.trim()) {
              message = parsed.message.trim().slice(0, 1000);
            }
          } catch {
            // fallback default text
          }
          const sent: string[] = [];
          const errors: string[] = [];
          if (telegramBotToken && telegramChatId) {
            try {
              const r = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ chat_id: telegramChatId, text: message }),
                signal: AbortSignal.timeout(8000),
              });
              if (r.ok) sent.push('telegram');
              else errors.push(`telegram HTTP ${r.status}`);
            } catch (err) {
              errors.push(`telegram: ${scrubSecret(err instanceof Error ? err.message : String(err), telegramBotToken)}`);
            }
          }
          if (discordWebhookUrl) {
            try {
              const r = await fetch(discordWebhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ content: message }),
                signal: AbortSignal.timeout(8000),
              });
              if (r.ok) sent.push('discord');
              else errors.push(`discord HTTP ${r.status}`);
            } catch (err) {
              errors.push(`discord: ${scrubSecret(err instanceof Error ? err.message : String(err), discordWebhookUrl)}`);
            }
          }
          if (sent.length === 0 && errors.length === 0) {
            sendJson(res, 400, {
              error: 'No webhook configured. Set TELEGRAM_BOT_TOKEN + TELEGRAM_CHAT_ID or DISCORD_WEBHOOK_URL in .env.local.',
            });
            return;
          }
          sendJson(res, sent.length > 0 ? 200 : 502, { sent, errors });
        })();
      });
      return;
    }
    if (reqUrl.startsWith('/api/fetch-orderbook')) {
      void handleCryptoHftOrderBook(new URL(reqUrl, 'http://127.0.0.1'), req, res, serverCryptoHftKey);
      return;
    }
    if (reqUrl.startsWith('/api/fetch-derivatives')) {
      void handleCryptoHftDerivatives(new URL(reqUrl, 'http://127.0.0.1'), req, res, serverCryptoHftKey);
      return;
    }
    if (!reqUrl.startsWith('/api/fetch-candles')) {
      next();
      return;
    }
    const parsed = new URL(reqUrl, 'http://127.0.0.1');
    const provider = parsed.searchParams.get('provider') ?? '';
    if (!ALLOWED_PROVIDERS.has(provider)) {
      sendJson(res, 400, { error: `Unsupported provider '${provider}'. Allowed: dukascopy, binance_spot, twelvedata, cryptohftdata.` });
      return;
    }

    const hasOverrideKey = typeof req.headers['x-provider-api-key'] === 'string' && req.headers['x-provider-api-key'].trim().length > 0;
    const cacheKey = hasOverrideKey ? '' : parsed.searchParams.toString();
    if (cacheKey) {
      const hit = candleCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Meridian-Cache', 'HIT');
        res.end(hit.payload);
        return;
      }
      const origEnd = res.end.bind(res);
      res.end = ((chunk?: unknown, ...rest: unknown[]) => {
        if (res.statusCode === 200 && typeof chunk === 'string') {
          if (candleCache.size > 40) {
            const oldest = candleCache.keys().next().value;
            if (oldest !== undefined) candleCache.delete(oldest);
          }
          candleCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload: chunk });
        }
        return (origEnd as (...args: unknown[]) => ServerResponse)(chunk, ...rest);
      }) as typeof res.end;
    }

    const run =
      provider === 'dukascopy'
        ? handleDukascopy(parsed, res)
        : provider === 'binance_spot'
          ? handleBinance(parsed, req, res)
          : provider === 'cryptohftdata'
            ? handleCryptoHftData(parsed, req, res, serverCryptoHftKey)
            : handleTwelveData(parsed, req, res, serverTwelveDataKey);
    void run;
  };

  return {
    name: 'meridian-provider-proxy',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
