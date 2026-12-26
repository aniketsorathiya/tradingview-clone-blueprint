# TradingView Clone — System Architecture Blueprint

A production-grade system design blueprint for a real-time financial charting, technical analysis, scripting, alerting, and social trading platform (TradingView clone).

## Table of Contents

- [Overview & Core Requirements](#overview--core-requirements)
- [High-Level Architecture](#high-level-architecture)
- [Core Subsystems](#core-subsystems)
  - [1. Market Data Ingestion & Normalization](#1-market-data-ingestion--normalization)
  - [2. Time-Series Storage & OHLCV Aggregation](#2-time-series-storage--ohlcv-aggregation)
  - [3. Real-Time Streaming Gateway](#3-real-time-streaming-gateway)
  - [4. High-Performance Charting Engine (Frontend)](#4-high-performance-charting-engine-frontend)
  - [5. Custom Indicator & Scripting Engine (Pine-like DSL)](#5-custom-indicator--scripting-engine-pine-like-dsl)
  - [6. Real-Time Alerting Engine](#6-real-time-alerting-engine)
  - [7. Backtesting & Paper Trading Engine](#7-backtesting--paper-trading-engine)
  - [8. Watchlists, Layouts & Social Publishing](#8-watchlists-layouts--social-publishing)
- [Data Models & Storage](#data-models--storage)
- [API & WebSocket Contracts](#api--websocket-contracts)
- [Performance, Scaling & Latency Budgets](#performance-scaling--latency-budgets)
- [Security & Compliance](#security--compliance)
- [Suggested Repository Structure](#suggested-repository-structure)

---

## Overview & Core Requirements

### Functional Requirements
1. **Multi-Asset Real-Time Charts**: Stocks, Crypto, Forex, Futures, Indices across timeframes (`1s`, `1m`, `5m`, `15m`, `1h`, `4h`, `1D`, `1W`, `1M`).
2. **Interactive Charting UI**: 60fps pan/zoom, candlestick/heikin-ashi/line/area/bar/volume-profile, multi-chart layouts (1x1 to 4x4), synchronized crosshairs, drawing tools (trendlines, Fibonacci, channels, annotations).
3. **Technical Indicators & Scripting**: 100+ built-in indicators (SMA, EMA, RSI, MACD, Bollinger Bands, VWAP) + sandboxed custom scripting language for user-defined indicators and strategies.
4. **Alerts**: Price, indicator-crossover, and drawing-based alerts delivered via WebSocket push, email, SMS, and webhooks.
5. **Backtesting & Paper Trading**: Historical strategy simulation with slippage/commission modeling + virtual order book execution.
6. **Social & Workspaces**: Saved chart layouts, watchlists, screener, published trade ideas, and comments.

### Non-Functional Requirements
- **Tick-to-Glass Latency**: < 100 ms (p95) from exchange feed receipt to client canvas render.
- **Chart Render Performance**: 60 fps with 10,000+ visible candles and 10+ active overlays.
- **Concurrency**: 100k–1M+ concurrent WebSocket connections.
- **Availability**: 99.95% uptime; zero data loss for persisted OHLCV bars and user alerts.

---

## High-Level Architecture

```mermaid
flowchart TB
    subgraph Exchanges["External Market Data Providers"]
        EX1["Crypto Exchanges (Binance, Coinbase)"]
        EX2["Equities / Futures (Polygon, IEX, SIP)"]
        EX3["FX / Macro Feeds"]
    end

    subgraph Ingestion["Ingestion & Normalization Layer"]
        CONN["Feed Connectors (Go / Rust)"]
        NORM["Normalizer & Deduplicator"]
        KAFKA[("Kafka / Redpanda\n(ticks.raw, bars.1s, bars.1m)")]
    end

    subgraph Processing["Stream Processing & Engines"]
        AGG["OHLCV Rollup Engine\n(Flink / Rust)"]
        ALERT["Alert Evaluator\n(Stateful Stream)"]
        SCRIPT["Sandboxed Script Worker\n(WASM / V8 Isolate)"]
        BT["Backtest Runner\n(Distributed Workers)"]
    end

    subgraph Storage["Polyglot Storage"]
        TSDB[("ClickHouse / TimescaleDB\n(Ticks & OHLCV)")]
        REDIS[("Redis Cluster\n(Hot Bars, Pub/Sub, Sessions)")]
        PG[("PostgreSQL\n(Users, Layouts, Alerts, Social)")]
        S3[("Object Storage (S3)\n(Cold Ticks, Snapshots)")]
    end

    subgraph Edge["Edge & API Gateway"]
        CDN["CDN / WAF"]
        WSGW["WebSocket Streaming Gateway\n(Go / Rust + Epoll)"]
        APIGW["REST / GraphQL API Gateway"]
    end

    subgraph Client["Frontend (Web / Desktop)"]
        UI["React / TypeScript App"]
        CANVAS["HTML5 Canvas / WebGL Chart Engine"]
        WORKER["Web Workers\n(Indicator Math & Parsing)"]
    end

    EX1 & EX2 & EX3 --> CONN --> NORM --> KAFKA
    KAFKA --> AGG --> TSDB
    AGG --> REDIS
    KAFKA --> ALERT --> PG
    KAFKA --> WSGW
    REDIS --> WSGW
    TSDB --> S3
    TSDB --> APIGW
    PG --> APIGW
    SCRIPT --> APIGW
    BT --> TSDB
    WSGW <--> CDN <--> Client
    APIGW <--> CDN
    UI --> CANVAS
    UI <--> WORKER
```

---

## Core Subsystems

### 1. Market Data Ingestion & Normalization
- **Connectors**: Dedicated stateless Go or Rust services maintaining persistent WebSocket/FIX connections to upstream exchanges and market data vendors.
- **Normalization**: Maps vendor-specific symbols (e.g., `BTCUSDT`, `BTC-USD`) to canonical internal IDs (`BINANCE:BTCUSDT`), standardizes timestamps to UTC nanoseconds, and tags sequence numbers.
- **Deduplication & Gap Detection**: Tracks sequence IDs per symbol; triggers REST backfill jobs if gaps are detected.
- **Message Bus**: Publishes normalized ticks to partitioned Kafka/Redpanda topics (`ticks.<asset_class>`) keyed by `symbol_id` to guarantee per-symbol ordering.

### 2. Time-Series Storage & OHLCV Aggregation
- **Hot Path**: In-memory ring buffers + Redis Sorted Sets hold the last 24h of `1s` and `1m` bars for instant chart initialization.
- **Warm Path (OLAP / TSDB)**: **ClickHouse** (or TimescaleDB) stores historical `1s`, `1m`, `5m`, `1h`, `1D` OHLCV bars using materialized views for automatic rollups, columnar compression, and sub-50ms range scans.
- **Cold Path**: Raw tick archives partitioned by date/symbol in Parquet format on S3/GCS for deep backtesting and replay.

### 3. Real-Time Streaming Gateway
- **Protocol**: Binary WebSocket frames (Protobuf or MessagePack) with optional gzip/zstd compression to minimize bandwidth.
- **Fan-out Architecture**:
  - Gateway nodes subscribe to Redis Pub/Sub or NATS JetStream subjects per active symbol (`quote:<symbol_id>`, `bar:1m:<symbol_id>`).
  - Clients send `SUBSCRIBE` / `UNSUBSCRIBE` messages for visible chart symbols and watchlist items.
  - **Backpressure & Coalescing**: If a client's send buffer backs up, intermediate ticks are coalesced into the latest quote/bar state rather than queuing stale updates.

### 4. High-Performance Charting Engine (Frontend)
- **Multi-Layer Canvas / WebGL**:
  1. **Base Layer**: Gridlines, price/time axes, watermark.
  2. **Series Layer**: Candles, wicks, volume bars, area/line series (rendered via `requestAnimationFrame` dirty-rect or full-viewport redraw).
  3. **Overlay Layer**: Indicators, moving averages, Bollinger bands.
  4. **Interaction Layer**: Crosshair, tooltips, active drawing handles (decoupled so mouse movement doesn't re-render historical candles).
- **Data Management**:
  - **Viewport Virtualization**: Only slices `[visibleStartIndex - buffer, visibleEndIndex + buffer]` are processed and drawn.
  - **LTTB Downsampling**: Largest-Triangle-Three-Buckets or OHLC min-max bucketing when zoomed out to > 2,000 bars.
  - **Web Workers**: Offload indicator calculations (EMA, RSI, Ichimoku) and binary frame decoding off the main UI thread.

### 5. Custom Indicator & Scripting Engine (Pine-like DSL)
- **Language Design**: Vectorized, bar-by-bar execution model (e.g., `ta.sma(close, 20)`, `ta.crossover(a, b)`).
- **Execution Modes**:
  - **Client-side (WASM / JS)**: Fast execution for personal chart overlays without server round-trips.
  - **Server-side (Sandboxed WASM / V8 Isolates)**: Required for server-evaluated alerts and large-scale backtests, with strict CPU time, memory, and loop-iteration quotas.
- **AST & Type Checker**: Compiles script source to bytecode/WASM once on save and caches compiled artifacts.

### 6. Real-Time Alerting Engine
- **Stateful Stream Evaluator**: Subscribes to `bars.closed` and `ticks.raw` topics.
- **Indexing**: Active price alerts are stored in an in-memory **interval/B-tree index** per symbol (`price >= X`, `price <= Y`) for $O(\log N)$ lookup on every tick.
- **Condition Types**:
  - Simple price thresholds (one-time or recurring).
  - Indicator/script conditions evaluated on bar close or intrabar.
- **Delivery Pipeline**: Deduplicated alert events are pushed to a notification queue (`alerts.triggered`) consumed by workers for WebSocket push, email, SMS, and user-configured webhooks (with exponential backoff & HMAC signatures).

### 7. Backtesting & Paper Trading Engine
- **Bar Replay & Strategy Runner**: Iterates over historical OHLCV + tick data from ClickHouse/Parquet, executing compiled strategy scripts.
- **Order Fill Simulator**: Models market/limit/stop orders, configurable commission, spread, and slippage.
- **Metrics Computed**: Net profit, max drawdown, Sharpe/Sortino ratio, win rate, profit factor, equity curve, and trade-by-trade ledger.
- **Paper Trading**: Persists virtual accounts, open positions, and pending orders in PostgreSQL with real-time mark-to-market PnL driven by the live tick stream.

### 8. Watchlists, Layouts & Social Publishing
- **Workspaces & Layouts**: JSON-serialized chart configurations (symbol, timeframe, indicators, drawings, split-pane layout) stored in PostgreSQL with optimistic concurrency (`version` / ETag) and auto-save debouncing.
- **Social Feed**: Trade ideas (chart snapshot PNG/SVG + interactive state + markdown thesis), likes, comments, and user follow graphs.
- **Market Screener**: Periodic materialized view or ClickHouse query computing real-time technical filters (e.g., `RSI(14) < 30 AND Volume > 2x Avg`).

---

## Data Models & Storage

See [docs/data-models.md](./docs/data-models.md) for full SQL/ClickHouse schemas and [docs/api-contracts.md](./docs/api-contracts.md) for REST & WebSocket specifications.

---

## Performance, Scaling & Latency Budgets

| Stage | Target Latency (p95) | Scaling Strategy |
| :--- | :--- | :--- |
| Exchange Feed → Kafka | < 15 ms | Regional co-located connectors |
| Kafka → OHLCV Rollup → Redis | < 20 ms | Partitioned by `symbol_id` |
| Redis → WebSocket Gateway → Client | < 40 ms | Horizontal GW pods behind L4/L7 LB |
| Client Decode + Canvas Render | < 16 ms (60 fps) | Web Workers + dirty-layer Canvas |
| Historical Bar Query (1,000 bars) | < 50 ms | ClickHouse + Redis hot-tail cache |

---

## Security & Compliance
- **Auth**: OAuth2 / OIDC + short-lived JWTs; WebSocket authentication via initial handshake token or ticket endpoint.
- **Rate Limiting**: Token bucket per user/IP on REST & WebSocket subscriptions; tier-based limits (max concurrent charts, alerts, indicators).
- **Script Sandboxing**: Zero filesystem/network access in WASM/V8 isolates; deterministic execution timeouts.
- **Market Data Licensing**: Entitlements middleware verifying user exchange-data subscriptions before streaming delayed vs. real-time feeds.

---

## Suggested Repository Structure

```text
tradingview-clone-blueprint/
├── README.md                    # System architecture overview (this document)
├── docs/
│   ├── data-models.md           # ClickHouse, PostgreSQL & Redis schemas
│   ├── api-contracts.md         # REST endpoints & WebSocket binary/JSON protocol
│   ├── charting-engine.md       # Canvas/WebGL rendering & indicator pipeline
│   └── deployment.md            # Kubernetes, observability & DR topology
└── diagrams/
    └── architecture.mmd         # Standalone Mermaid architecture diagram
```
