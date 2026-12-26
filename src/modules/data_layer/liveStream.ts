import type { Timeframe } from '../../contracts';

export type LiveStreamState = 'OFF' | 'CONNECTING' | 'LIVE' | 'RECONNECTING' | 'STALE';

export interface LiveTickCandle {
  openTimeUtc: number;
  closeTimeUtc: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  isClosed: boolean;
}

const BINANCE_WS_TF: Partial<Record<Timeframe, string>> = {
  '1m': '1m',
  '3m': '3m',
  '5m': '5m',
  '15m': '15m',
  '30m': '30m',
  '1h': '1h',
  '2h': '2h',
  '4h': '4h',
  '1d': '1d',
  '1w': '1w',
  '1M': '1M',
};

/**
 * Connects directly to Binance Spot public kline WebSocket (zero API key required).
 * Reports honest connection state (CONNECTING / LIVE / RECONNECTING / STALE). Never invents ticks.
 */
export function connectBinanceKlineStream(params: {
  symbol: string;
  timeframe: Timeframe;
  onCandle: (bar: LiveTickCandle) => void;
  onState: (state: LiveStreamState) => void;
}): () => void {
  const wsTf = BINANCE_WS_TF[params.timeframe];
  if (!wsTf || typeof WebSocket === 'undefined') {
    params.onState('STALE');
    return () => {};
  }
  const sym = params.symbol.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
  const url = `wss://stream.binance.com:9443/ws/${sym}@kline_${wsTf}`;
  let closedByCaller = false;
  let ws: WebSocket | null = null;
  let retryTimer: number | null = null;

  const open = () => {
    if (closedByCaller) return;
    params.onState('CONNECTING');
    try {
      ws = new WebSocket(url);
    } catch {
      params.onState('RECONNECTING');
      retryTimer = window.setTimeout(open, 5000);
      return;
    }
    ws.onopen = () => {
      if (!closedByCaller) params.onState('LIVE');
    };
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as {
          k?: { t: number; T: number; o: string; h: string; l: string; c: string; v: string; x: boolean };
        };
        const k = msg.k;
        if (!k) return;
        const o = Number(k.o);
        const h = Number(k.h);
        const l = Number(k.l);
        const c = Number(k.c);
        const v = Number(k.v);
        if (![o, h, l, c].every((n) => Number.isFinite(n) && n > 0)) return;
        params.onCandle({
          openTimeUtc: k.t,
          closeTimeUtc: k.T,
          open: o,
          high: h,
          low: l,
          close: c,
          volume: Number.isFinite(v) && v >= 0 ? v : 0,
          isClosed: Boolean(k.x),
        });
      } catch {
        // ignore malformed frame
      }
    };
    ws.onerror = () => {
      if (!closedByCaller) params.onState('STALE');
    };
    ws.onclose = () => {
      if (closedByCaller) return;
      params.onState('RECONNECTING');
      retryTimer = window.setTimeout(open, 4000);
    };
  };

  open();
  return () => {
    closedByCaller = true;
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    try {
      ws?.close();
    } catch {
      // ignore
    }
    params.onState('OFF');
  };
}
