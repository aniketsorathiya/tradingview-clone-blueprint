# API & WebSocket Contracts

## REST API (v1)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/v1/symbols/search?q=BTC&type=crypto` | Fuzzy symbol search with exchange metadata |
| `GET` | `/api/v1/history?symbol=BINANCE:BTCUSDT&tf=1h&from=...&to=...&limit=1000` | Fetch historical OHLCV bars |
| `GET` | `/api/v1/layouts` | List user's saved chart layouts |
| `PUT` | `/api/v1/layouts/{id}` | Save/update chart layout (optimistic lock via `If-Match`) |
| `POST` | `/api/v1/alerts` | Create price or indicator alert |
| `POST` | `/api/v1/scripts/compile` | Validate & compile custom indicator script |
| `POST` | `/api/v1/backtest` | Submit strategy backtest job |

### Example History Response

```json
{
  "symbol": "BINANCE:BTCUSDT",
  "timeframe": "1h",
  "bars": [
    { "t": 1735171200000, "o": 94210.5, "h": 94850.0, "l": 94010.2, "c": 94680.0, "v": 1245.32 }
  ]
}
```

---

## WebSocket Streaming Protocol

Endpoint: `wss://stream.example.com/v1/ws?token=<ws_ticket>`

### Client -> Server

```json
{
  "op": "subscribe",
  "channels": [
    "bar:1m:BINANCE:BTCUSDT",
    "quote:NASDAQ:AAPL"
  ]
}
```

```json
{
  "op": "unsubscribe",
  "channels": ["quote:NASDAQ:AAPL"]
}
```

### Server -> Client

```json
{
  "ch": "bar:1m:BINANCE:BTCUSDT",
  "t": 1735171200000,
  "o": 94680.0,
  "h": 94710.0,
  "l": 94650.0,
  "c": 94695.5,
  "v": 18.42,
  "closed": false
}
```

### Heartbeat & Reconnect
- Server sends `ping` every 20s; client responds with `pong`.
- Client reconnects with exponential backoff + jitter and sends `last_seq` / `from` timestamp to backfill missed bars via `/api/v1/history`.
