# Data Models & Storage Schemas

## 1. ClickHouse (Time-Series OHLCV & Ticks)

```sql
CREATE TABLE market_ticks (
    symbol_id   LowCardinality(String),
    ts          DateTime64(9, 'UTC'),
    price       Decimal64(8),
    size        Decimal64(8),
    side        Enum8('buy' = 1, 'sell' = 2, 'unknown' = 0),
    seq_id      UInt64
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(ts)
ORDER BY (symbol_id, ts);

CREATE TABLE ohlcv_bars (
    symbol_id   LowCardinality(String),
    timeframe   LowCardinality(String), -- '1s', '1m', '5m', '15m', '1h', '4h', '1D'
    open_time   DateTime64(3, 'UTC'),
    open        Decimal64(8),
    high        Decimal64(8),
    low         Decimal64(8),
    close       Decimal64(8),
    volume      Decimal64(8),
    trade_count UInt32
)
ENGINE = ReplacingMergeTree()
PARTITION BY (timeframe, toYYYYMM(open_time))
ORDER BY (symbol_id, timeframe, open_time);
```

## 2. PostgreSQL (Core Relational Data)

```sql
CREATE TABLE users (
    id            UUID PRIMARY KEY,
    email         TEXT UNIQUE NOT NULL,
    handle        TEXT UNIQUE NOT NULL,
    plan_tier     TEXT NOT NULL DEFAULT 'free',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE chart_layouts (
    id            UUID PRIMARY KEY,
    user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name          TEXT NOT NULL,
    state_json    JSONB NOT NULL,
    version       INT NOT NULL DEFAULT 1,
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE alerts (
    id              UUID PRIMARY KEY,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    symbol_id       TEXT NOT NULL,
    timeframe       TEXT NOT NULL,
    condition_type  TEXT NOT NULL, -- 'price_above', 'price_below', 'script_signal'
    condition_spec  JSONB NOT NULL,
    delivery_config JSONB NOT NULL,
    status          TEXT NOT NULL DEFAULT 'active', -- 'active', 'triggered', 'paused'
    last_fired_at   TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE watchlists (
    id          UUID PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    symbols     TEXT[] NOT NULL DEFAULT '{}'
);

CREATE TABLE scripts (
    id           UUID PRIMARY KEY,
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    source_code  TEXT NOT NULL,
    compiled_ref TEXT,
    is_public    BOOLEAN NOT NULL DEFAULT false,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

## 3. Redis (Hot Cache & Pub/Sub)

- `hot:bars:{symbol_id}:{timeframe}` — Sorted Set (`score = open_time_ms`, `member = compact JSON/msgpack bar`), capped to last 500 bars.
- `quote:latest:{symbol_id}` — Hash (`price`, `bid`, `ask`, `change_24h`, `volume_24h`, `ts`).
- Pub/Sub channels:
  - `stream:tick:{symbol_id}`
  - `stream:bar:{timeframe}:{symbol_id}`
