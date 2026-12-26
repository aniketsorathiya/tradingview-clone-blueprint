# SYSTEM_BLUEPRINT.md

> **Status:** Complete Production Architecture Specification — **Awaiting Owner Sign-Off on Recommended Stack & Data Feeds**
> **Read First:** [PRODUCT_RULES.md](file:///home/antigravity/PRODUCT_RULES.md) (every module and coding agent must obey `PRODUCT_RULES.md` before writing a single line of code).
> **Audience:** Non-coding product owner (plain-English decisions & risk reviews) + implementation engineers / AI coding agents (exact contracts, folder layout, invariants, and pass/fail tests with zero guesswork).

---

## 1. Executive Summary (Plain English)

You are building a **local-first, PC-only, TradingView-parity charting and backtesting platform** strictly for your own personal use—focused first on **Crypto (24/7, e.g., BTC)** and **Forex/Spot Metals (session-based, e.g., Gold / XAUUSD)**.

Because your #1 use case is **strategy backtesting**, this architecture treats **every silent flaw as a risk to real capital**:
- **Zero invented prices:** If a candle is missing, the chart visibly marks a **`DATA GAP`**. It never interpolates, smooths, or silently copies the previous close.
- **Zero look-ahead bias:** In Replay mode, a hard time-barrier (`ReplayClock`) sits between the historical database and every chart, indicator, and drawing measurement. Future bars physically cannot be read.
- **Exact decimal math:** Prices, alert triggers, spreads, and simulated fills use exact decimal/integer-scaled arithmetic—never sloppy binary floating-point rounding.
- **Honest market hours:** Gold/Forex weekend closes are explicitly modeled as **Expected Closed Sessions**, so real missing Tuesday candles stand out immediately.
- **Crash-safe local storage:** All drawings, watchlists, indicators, alerts, and layouts live on your PC inside atomic, versioned, auto-backed-up local storage.

---

## 2. Recommended Production Stack (For Owner Approval)

> **Why I am recommending this stack:** Your rules call for **local-first on PC**, **close TradingView parity**, **fully production-ready**, **zero monetization/cloud complexity**, and **built by an AI agent**. This stack uses mature, free, open-source tools with strict types, tiny memory footprint, fast multi-year historical queries, and true multi-monitor support.

| Layer | Recommended Choice | Plain-English Reason |
|---|---|---|
| **Desktop Shell & Multi-Monitor** | **Tauri v2 (Rust backend + OS native WebView)** | True native multi-monitor pop-out windows, direct fast local disk access, much lower RAM usage than Electron when 20+ charts are open, cross-platform (Windows primary; macOS/Linux compatible). |
| **UI & Workspace Shell** | **TypeScript (`strict: true`) + React 19 + Vite + Zustand** | Huge ecosystem, crystal-clear typing so AI coding agents catch contract mismatches at compile time, crisp TradingView-like toolbar/panel/modal ergonomics. |
| **Chart Rendering Core** | **Custom Multi-Layer HTML5 Canvas 2D Engine** (inside `CHART_ENGINE`) | Off-the-shelf chart libraries (e.g., Lightweight Charts) cannot easily match TradingView's full drawing suite, Fib/channel geometry, pixel-exact gap bands, multi-layer replay curtain, and custom indicator fills. Owning our Canvas 2D layers guarantees full parity and pixel stability. |
| **Historical Market Data Store** | **Apache Parquet + DuckDB (embedded)** | Stores years of 1-minute (and tick) BTC & Gold history locally in compressed files with blazing-fast analytical queries (millions of rows in milliseconds) and zero external database server. |
| **Workspace & App Database** | **SQLite (WAL mode) + rolling backups** | Rock-solid, crash-safe local storage for watchlists, drawings, layouts, alert rules, data-source manifests, and audit logs. |
| **Price & Backtest Math** | **Fixed-scale integer / `decimal` arithmetic** | Prevents subtle rounding bugs (like `2650.10 + 0.20 = 2650.3000000000002`) that break Gold pip alerts, stop-loss hits, and indicator equality checks. |
| **Custom Scripting Sandbox** | **Custom Pine-like Lexer/Parser/AST + Sandboxed Worker VM** | Parses familiar Pine-style syntax (`open`, `high`, `low`, `close`, `volume`, `ta.ema`, `strategy.entry`, etc.) in an isolated worker with hard step/time/memory limits—a buggy script can never freeze the UI or touch your files. |
| **Live Feed Adapters (Rust)** | **Isolated WebSocket / REST adapters in `src-tauri`** | Keeps rate limits, reconnection, sequence checks, and timestamp normalization cleanly isolated from the UI. Supports CSV/Parquet import, crypto spot/perp feeds (e.g., Binance/Bybit public APIs), and pluggable forex/gold feeds (e.g., Dukascopy/OANDA/Twelve Data). |
| **Automated Verification** | **Vitest + Playwright + Rust `cargo test` + Golden Fixture Suite** | Automated unit, determinism, visual pixel-diff, reference indicator accuracy, and 20-chart stress tests run before any release gate passes. |

**Owner decisions still to confirm before coding Phase 1:**
1. **Your PC OS:** Windows 10/11, macOS, or Linux?
2. **Initial historical data files:** Do you already have CSV/Parquet files for BTC/Gold, or should Phase 1 include built-in importers for Binance public historical dumps + Dukascopy/CSV forex data?
3. **Live data urgency:** Is **historical + replay first** good for Phase 1, with **live WebSocket feeds** wired in Phase 4 (Strong v1)?

---

## 3. High-Level Architecture & Strict Data-Flow Boundaries

```mermaid
flowchart TD
    EXT["External Sources (CSV/Parquet, Crypto WS/REST, FX/Gold Feeds)"] --> DATA["DATA_LAYER (Raw Immutable Candles + Session Calendar + Gap Flags)"]
    DATA -->|"Clock-gated ReadHandle"| REPLAY["REPLAY_ENGINE (ReplayClock + Read Barrier + Optional Sim Fill Ledger)"]
    DATA -->|"Live Mode ReadHandle"| GATE["Immutable Series Snapshot (Read-Only)"]
    REPLAY -->|"Replay Mode ReadHandle (<= cursor_ts)"| GATE

    GATE --> IND["INDICATOR_ENGINE (Built-in + Pine-like VM + Repaint Audit)"]
    GATE --> CHART["CHART_ENGINE (Multi-Layer Canvas Renderer + Crosshair)"]
    IND --> CHART
    DRAW["DRAWING_TOOLS (Anchored Shapes + Object Tree + Measurements)"] --> CHART

    GATE --> ALERT["ALERT_SYSTEM (Deterministic Rule Evaluator + Delivery)"]
    IND --> ALERT
    DRAW --> ALERT

    LAYOUT["LAYOUT_MANAGER (Panes, Multi-Monitor Windows, Sync Bus)"] --> CHART
    LAYOUT --> REPLAY
    LAYOUT --> PERSIST["WORKSPACE_PERSISTENCE (Atomic SQLite + Migrations + Backups)"]
    DRAW --> PERSIST
    IND --> PERSIST
    ALERT --> PERSIST

    PERF["PERFORMANCE_GUARD (FPS, RAM, Worker Budgets, Tick Batching)"] -.->|"Throttles render cadence only (never alters data)"| CHART
    PERF -.->|"Monitors queues"| IND
    PERF -.->|"Monitors queues"| REPLAY
```

### Non-Negotiable Architecture Rules
1. **Unidirectional data flow:** Only `DATA_LAYER` writes market data. Downstream modules receive **frozen/immutable read-only snapshots**.
2. **Shared immutable contracts package (`src/contracts/`):** Zero business logic—only TypeScript/Rust types, schemas, units, and error codes so modules cannot drift apart.
3. **Hard Replay Firewall:** Neither `CHART_ENGINE`, `INDICATOR_ENGINE`, `DRAWING_TOOLS`, nor `ALERT_SYSTEM` may query `DATA_LAYER` directly when a pane is in Replay mode; they receive data **exclusively** through `REPLAY_ENGINE`'s time-capped `VisibleDataWindow`.
4. **No silent defaults:** Every timeframe aggregation, timezone display, spread assumption, and fill model must be explicit and recorded in the workspace state.
5. **Single-pane crash isolation:** A failing script, corrupt drawing record, or disconnected feed must isolate to the affected pane/indicator with a clear visible error banner—never crashing the whole app or blanking other charts.

---

## 4. Core Data Integrity Contract (Applies to Every Module)

### 4.1 Canonical Candle Schema (`CandleRecord`)
Every candle stored or rendered anywhere in the system **must** carry these fields—no bare `[t, o, h, l, c]` arrays allowed across module boundaries:

| Field | Type | Rule / Meaning |
|---|---|---|
| `venue` | `string` | Exact source venue (e.g., `binance_spot`, `dukascopy`, `local_csv_icmarkets`). Never mix venues silently. |
| `symbol` | `string` | Canonical instrument ID (e.g., `BTCUSDT`, `XAUUSD`). |
| `timeframe` | `string` | Base interval (e.g., `1m`, `5m`, `1h`, `1d`) — derived HTF bars list their `derived_from` source timeframe. |
| `open_time_utc` | `int64` (ms) | Exact UTC bar open timestamp, aligned strictly to session/interval boundary. |
| `close_time_utc` | `int64` (ms) | Exact UTC bar close timestamp (exclusive). |
| `price_basis` | `enum` | `last` \| `bid` \| `ask` \| `mid` (critical for Gold/Forex!). |
| `price_scale` | `uint8` | Decimal precision scale (e.g., `2` for BTCUSDT, `3` for XAUUSD, `5` for EURUSD). |
| `open`, `high`, `low`, `close` | `int64` | Scaled fixed-point integer values. Hard invariant: `low <= min(open, close)` and `high >= max(open, close)`. |
| `volume` | `int64` | Scaled volume; `0` only if source explicitly reported zero (never defaulted when missing—use `volume_status: 'missing'`). |
| `is_closed` | `bool` | `false` only for the currently forming live or intrabar-replay candle. |
| `quality_flag` | `enum` | `verified` \| `unverified_import` \| `partial_bar` \| `out_of_order_flagged` \| `late_revision`. |
| `source_batch_id` | `string` | Immutable ID pointing to the exact CSV import file hash or API ingestion batch. |
| `ingested_at_utc` | `int64` (ms) | When the local DB received this record (used to audit live latency & stale feeds). |

### 4.2 Gap & Session Classification (Crypto vs. Forex/Gold)
Instead of guessing whether a hole in timestamps is broken data, every instrument links to a **Session Calendar** (`CalendarSpec`):
- **Crypto (e.g., `BTCUSDT`):** 24/7/365. Any missing expected interval is **always** a `MISSING_DATA_GAP`.
- **Forex / Spot Metals (e.g., `XAUUSD`):** Weekly session schedule + DST-aware timezone (New York 17:00 rollover) + explicit holiday list.
  - Missing bar during weekend/holiday → `EXPECTED_CLOSED_SESSION` (chart collapses cleanly or shades subtly as market closed—**never** counted as a data error).
  - Missing bar during open session → `MISSING_DATA_GAP` (**must** draw a visible hatched warning band + header badge showing exact missing time range).
- **Delayed live feed:** If `now_utc - last_message_at_utc > stale_threshold_ms` while market is open → `STALE_FEED` amber/red badge with exact elapsed age (e.g., `STALE 42s`).
- **Missing volume:** Displayed as `N/A`—never silently turned into zero if absent.

### 4.3 Higher-Timeframe (HTF) Construction Rules
- Higher-timeframe bars (e.g., `15m`, `1h`, `4h`, `1D`) are **deterministically aggregated** from the lowest verified base timeframe **only when all constituent bars exist**—if 1 of 4 constituent `15m` bars is missing in a `1h` bar, the resulting `1h` bar is tagged `partial_bar` and displays a warning indicator (never silently treated as complete).
- Aggregation aligns strictly to the instrument's session anchor (e.g., UTC midnight for Crypto; NY 17:00 / configurable broker close for Gold/Forex `1D` bars so daily candles match TradingView).

---

## 5. Module Cards (9 Strictly Separated Modules)

> Plus two thin zero-logic foundations shared by all: `src/contracts/` (immutable data schemas & event types) and `src-tauri/` (window host & IPC bridge).

---

### Module 1: `DATA_LAYER`
- **Single responsibility:** Ingest, validate, store, cache, aggregate, and serve immutable historical and real-time market data with verifiable source metadata and explicit gap/session classification.
- **Reads / depends on:** External CSV/Parquet files, configured crypto/forex REST & WebSocket adapters, instrument `CalendarSpec` files, `src/contracts/`.
- **Outputs:** Immutable `CandleSeries` chunks, `GapSegment[]` (`EXPECTED_CLOSED_SESSION` vs `MISSING_DATA_GAP`), `FeedHealthStatus` (`live`/`stale`/`disconnected`/`offline`), `ImportAuditReport`, `dataset_hash`.
- **Critical failure modes it must prevent:** Invented or interpolated prices; silent mixing of two different venues (e.g., Binance vs Coinbase); broken OHLC invariants (`high < low`); duplicate or out-of-order timestamps; confusing Gold weekend closes with real gaps; timezone/DST rollover shift errors.
- **Explicitly forbidden to do:** Render pixels; run indicator or strategy math; modify or overwrite historical records without creating a logged `late_revision` version; fill missing bars with previous close or zero volume; bypass `REPLAY_ENGINE` when serving a replay pane.
- **Suggested file / folder structure:**
  ```text
  src-tauri/src/data_layer/
    mod.rs
    adapters/
      csv_parquet_importer.rs
      binance_adapter.rs
      fx_metals_adapter.rs      # Dukascopy / OANDA / Twelve Data pluggable interface
    calendar/
      session_calendar.rs       # 24/7 crypto vs DST-aware FX/Gold holidays & rollovers
    validator.rs                # OHLC invariants, monotonic timestamps, venue tagging
    aggregator.rs               # Base TF -> HTF deterministic builder + partial_bar tagging
    gap_detector.rs             # MISSING_DATA_GAP vs EXPECTED_CLOSED_SESSION
    storage_duckdb.rs           # Partitioned Parquet + DuckDB range queries
    manifest_store.rs           # source_batch_id hashes & late_revision ledger
  src/modules/data_layer/
    dataClient.ts               # Typed read-only client over Tauri IPC
    feedHealthStore.ts
  ```

---

### Module 2: `REPLAY_ENGINE`
- **Single responsibility:** Provide a deterministic, zero-look-ahead historical time barrier with bar-by-bar stepping, variable-speed continuous playback, jump-to-date, and optional realistic replay order/fill simulation derived solely from visible historical data.
- **Reads / depends on:** `DATA_LAYER` (historical base-timeframe candles + optional historical bid/ask/tick series), explicit user `ExecutionCostConfig` (spread, slippage, commission for FX/Gold/Crypto), `src/contracts/`.
- **Outputs:** `ReplaySessionState` (`playing`/`paused`/`ended`, `cursor_ts_utc`, `speed_multiplier`, `available_range`), clock-gated `VisibleDataWindow` (strictly capped at `cursor_ts_utc`), `SimulatedOrderBookView` (only if historical tick/L2 data exists—otherwise explicitly marked `UNAVAILABLE`), `ReplayFillLedger`, deterministic `replay_run_hash`.
- **Critical failure modes it must prevent:** Look-ahead bias (leaking future bar highs/lows/closes or future HTF bar completions); non-deterministic playback (different indicator/fill results at 1× vs 10× speed); fabricating intrabar tick paths when only OHLC bars exist (must use explicit documented worst-case/conservative fill rule and warn the user); jumping across missing data gaps silently.
- **Explicitly forbidden to do:** Read or emit any candle with `open_time_utc > cursor_ts_utc`; expose a "complete" higher-timeframe bar before its final constituent lower-timeframe bar has passed `cursor_ts_utc`; invent order-book depth when source data is OHLC-only; silently assume zero spread/fees in Gold/Forex replay; paint charts or run indicator scripts directly.
- **Suggested file / folder structure:**
  ```text
  src/modules/replay_engine/
    replayController.ts         # Play, pause, step-forward, step-back (resets state deterministically), jump
    replayClock.ts              # Hard monotonic timestamp barrier (the anti-look-ahead wall)
    visibleWindowBuilder.ts     # Clips current forming HTF candle to ONLY elapsed base bars <= cursor_ts
    gapBehavior.ts              # Pauses/badges clearly when replay hits MISSING_DATA_GAP
    simBroker.ts                # Optional replay paper-trading ledger w/ explicit spread/slippage/fee model
    orderBookSim.ts             # Strictly activates ONLY when real L2/tick data is attached; else 'UNAVAILABLE'
    replayHash.ts               # Generates reproducible run checksum for tests & audit logs
    __tests__/
      lookAheadFirewall.test.ts
      determinism.test.ts
  ```

---

### Module 3: `CHART_ENGINE`
- **Single responsibility:** Render high-DPI, pixel-stable multi-timeframe price charts (candles, bars, line, area, Heikin Ashi flagged as transformed) with smooth zoom/pan, price/time axes, crosshair, gap/stale overlays, and composited indicator/drawing layers.
- **Reads / depends on:** `VisibleDataWindow` (from `REPLAY_ENGINE` or live `DATA_LAYER`), `IndicatorRenderOutput[]` (from `INDICATOR_ENGINE`), `DrawingRenderPrimitive[]` (from `DRAWING_TOOLS`), `PaneViewportConfig` (from `LAYOUT_MANAGER`), `FrameBudget` (from `PERFORMANCE_GUARD`).
- **Outputs:** Painted multi-layer Canvas 2D surfaces, exact coordinate transform API (`timeToX`, `xToTime`, `priceToY`, `yToPrice`), cursor hover events (`CrosshairPayload`), viewport range updates (`visible_start_ts`, `visible_end_ts`, `price_scale_mode`).
- **Critical failure modes it must prevent:** Shimmering/blurry candlesticks on high-DPI monitors (must snap candle bodies/wicks to integer device pixels); price-scale drift or accidental NaN crashes; rendering transformed candles (e.g., Heikin Ashi) without a clear visual badge warning that prices are synthetic; hiding `MISSING_DATA_GAP` or `STALE_FEED` status; crosshair lagging behind cursor; visual mismatch between zoomed-in and zoomed-out extremes.
- **Explicitly forbidden to do:** Fetch raw data directly from external APIs; mutate candle data; compute indicator math; store drawings or workspace files; run user scripts; silently hide partial/stale bar badges.
- **Suggested file / folder structure:**
  ```text
  src/modules/chart_engine/
    ChartSurface.tsx            # Thin React shell mounting stacked Canvas layers
    layers/
      gridAndAxesLayer.ts       # Time/price scales (linear, log, %) + session separators
      seriesLayer.ts            # Pixel-snapped candles, hollow candles, bars, line, area, gap bands
      indicatorLayer.ts         # Plots, histograms, fills, background highlights, tables/labels
      drawingLayer.ts           # Renders primitives supplied by DRAWING_TOOLS
      overlayHudLayer.ts        # OHLC legend, STALE/GAP/REPLAY/REPAINT badges, spread line
      crosshairLayer.ts         # High-frequency cursor layer (repaints without redrawing candles)
    scale/
      timeScale.ts              # Index-based logical coordinates + gap-aware timestamp mapping
      priceScale.ts             # Exact decimal auto-scale, manual drag scale, log/percent modes
    interaction/
      zoomPanController.ts      # Mouse wheel, drag pan, double-click reset, keyboard shortcuts
    pixelSnap.ts                # DPR-aware sub-pixel snapping helper
  ```

---

### Module 4: `DRAWING_TOOLS`
- **Single responsibility:** Manage the complete TradingView-parity annotation suite anchored strictly to market coordinates (`(timestamp, price)`), including object tree hierarchy, locking, visibility, magnet snapping, styles, templates, and exact measurement math.
- **Reads / depends on:** Pointer events converted via `CHART_ENGINE` coordinate API, `CandleSeries` (read-only, strictly for magnet OHLC snapping & bar-count/date-range math), `WORKSPACE_PERSISTENCE` (load initial state), `src/contracts/`.
- **Outputs:** `DrawingObject[]` (versioned, serializable), `DrawingRenderPrimitive[]` for `CHART_ENGINE`, `ObjectTreeView` (groups, folders, z-order, lock/hide toggles), `DrawingGeometryEvent` (for `ALERT_SYSTEM` trendline/level cross checks).
- **Critical failure modes it must prevent:** Drawings shifting/drifting across zoom levels, timeframe changes, or workspace reloads (prevented by anchoring strictly to UTC timestamps + scaled integer prices, **never** pixel `x/y`!); accidental deletion of locked drawings; breaking on weekends/closed sessions (date-range & bar-count tools must clearly state *trading bars* vs *calendar time*); NaN slopes on vertical lines.
- **Explicitly forbidden to do:** Paint directly to Canvas; alter market candles; create/read future bars during Replay mode when using magnet snap; write directly to SQLite or disk; run alert delivery notifications.
- **Suggested file / folder structure:**
  ```text
  src/modules/drawing_tools/
    drawingStore.ts             # Per-symbol/layout drawing state + undo/redo command stack
    model/
      drawingTypes.ts           # Trendline, Ray, Extended, HLine, VLine, Fib Retracement/Ext,
                                # Parallel Channel, Pitchfork, Rect, Ellipse, Path, Brush,
                                # Text/Callout, Long/Short Position, Price/Date Range Measure
      coordinateAnchor.ts       # Strict (utc_ts, scaled_price) anchoring + bar-index resolution
    math/
      geometry.ts               # Exact ray projection, channel parallel, fib ratios, hit-testing
      magnetSnap.ts             # Snaps to O/H/L/C strictly inside VisibleDataWindow
      measurement.ts            # Exact pips/points/$/% and risk-reward math (decimal-safe)
    objectTree/
      objectTreeModel.ts        # Folders, z-index ordering, lock/unlock, visibility, sync-across-layout
    renderAdapter.ts            # Converts domain objects -> DrawingRenderPrimitive[]
    styleTemplates.ts           # Reusable drawing presets
  ```

---

### Module 5: `INDICATOR_ENGINE`
- **Single responsibility:** Execute built-in technical indicators and sandboxed custom Pine-like scripts deterministically over immutable candle snapshots, resolving dependencies in order while auditing and flagging repainting or look-ahead risks.
- **Reads / depends on:** Immutable `VisibleDataWindow` (read-only), indicator/script definitions & user parameters, optional explicitly requested higher-timeframe series (routed through the **same** clock barrier in Replay mode!), `PERFORMANCE_GUARD` worker budget.
- **Outputs:** `IndicatorRenderOutput[]` (plots, histograms, shapes, fills, tables, labels, strategy equity/trade markers), `DependencyGraph`, `ScriptCompileResult` (exact line/column diagnostics), `IntegrityAuditReport` (explicit flags for `lookahead_on`, `unconfirmed_htf_ref`, `uses_varip`, `repaint_risk`), `indicator_result_hash`.
- **Critical failure modes it must prevent:** Indicator values mismatching TradingView/reference math; silent repainting (e.g., `request.security()` pulling a future unclosed HTF bar); infinite loops or huge allocations freezing the UI; circular dependencies between chained indicators ("indicator on indicator"); non-deterministic floating-point drift across runs.
- **Explicitly forbidden to do:** Access future bars outside `VisibleDataWindow`; touch filesystem, network, or OS APIs from inside custom scripts; mutate `CandleSeries`; send alerts directly; paint directly to Canvas.
- **Suggested file / folder structure:**
  ```text
  src/modules/indicator_engine/
    builtins/                   # Verified reference implementations (SMA, EMA, WMA, VWAP, RSI,
                                # MACD, Bollinger, ATR, Stoch, ADX, Supertrend, Ichimoku, Pivot, Volume Profile)
    pine_lang/
      lexer.ts
      parser.ts
      ast.ts
      typeChecker.ts
      dependencyResolver.ts     # Topological sort + cycle detection (indicator-on-indicator)
      repaintAuditor.ts         # Flags lookahead, unconfirmed security() calls, intra-bar repaint
      sandboxVm.ts              # Deterministic bar-by-bar VM with step/memory/timeout limits
      stdlib/                   # ta.*, math.*, str.*, array.*, color.*, strategy.*
    worker/
      indicatorWorker.ts        # Runs heavy indicators & scripts completely off UI thread
    __tests__/
      referenceParity/          # Golden CSVs comparing outputs against verified reference values
      repaintAudit.test.ts
  ```

---

### Module 6: `LAYOUT_MANAGER`
- **Single responsibility:** Orchestrate multi-chart pane layouts (1-up through 8+ grids), native multi-monitor pop-out windows, pane focus, and explicit synchronization channels (symbol, timeframe, crosshair, date range, replay clock, drawings).
- **Reads / depends on:** User layout actions, `WORKSPACE_PERSISTENCE` (loaded layout tree), OS display metadata via Tauri window manager, `CrosshairPayload` events.
- **Outputs:** Active `LayoutTree`, `WindowDescriptor[]` (for multi-monitor pop-outs), `PaneConfig` per chart pane, typed `SyncBus` messages (`symbol_sync`, `tf_sync`, `crosshair_sync`, `time_range_sync`, `replay_sync`), serializable `LayoutSnapshot`.
- **Critical failure modes it must prevent:** Multi-layout/multi-monitor desync (e.g., Monitor 2 stuck on `ETHUSDT` while synced group says `BTCUSDT`); infinite sync feedback loops (Pane A updates Pane B updates Pane A); orphaned pop-out windows after disconnecting a second monitor (must auto-reclaim onto primary screen safely); losing active pane state when resizing splits.
- **Explicitly forbidden to do:** Store or query market candles; perform chart rendering or indicator math; silently override a user's unlinked pane; write directly to SQLite.
- **Suggested file / folder structure:**
  ```text
  src/modules/layout_manager/
    layoutStore.ts              # Split-tree grid model (1x1, 1x2, 2x2, 3x2, 4x2, custom splits)
    presets.ts                  # TradingView-style layout templates
    syncBus.ts                  # Loop-free event bus with origin-pane ID & monotonic sequence numbers
    multiMonitor/
      windowRegistry.ts         # Tracks native Tauri pop-out windows & heartbeats
      displayRecovery.ts        # Auto-pulls off-screen windows back to primary monitor safely
    watchlistBridge.ts          # Routes watchlist symbol click -> active or color-linked pane group
  ```

---

### Module 7: `ALERT_SYSTEM`
- **Single responsibility:** Evaluate price, indicator, and drawing-intersection alert rules deterministically (both live and optional replay audit log), enforce strict deduplication and cooldowns, and deliver reliable local PC notifications with a permanent trigger log.
- **Reads / depends on:** Finalized/tick candle events from `DATA_LAYER`, `IndicatorRenderOutput[]` from `INDICATOR_ENGINE`, `DrawingGeometryEvent` from `DRAWING_TOOLS`, `FeedHealthStatus` (to refuse trusting stale data!).
- **Outputs:** `AlertTriggerRecord[]` (immutable audit log with exact trigger timestamp, price, source batch ID, condition snapshot), native desktop notifications, configurable audio cues, visual chart marker requests.
- **Critical failure modes it must prevent:** Missing a trigger during a reconnect/gap; firing false alerts on **stale** or **disconnected** feeds; firing live desktop alarms during **Replay** mode (replay alerts must be clearly sandboxed as `REPLAY_SIM_ALERT`!); duplicate spam firing on every tick within the same candle; silent alert failure if OS notification permission is disabled (must show in-app fallback banner + log).
- **Explicitly forbidden to do:** Compute indicator values on its own; invent/interpolate price crossings across a `MISSING_DATA_GAP` (must emit `INDETERMINATE_DUE_TO_GAP` warning instead of pretending it did or didn't cross!); place trades or call external broker order APIs; lose alert definitions on crash.
- **Suggested file / folder structure:**
  ```text
  src/modules/alert_system/
    alertStore.ts               # Alert definitions, active/paused/expired/triggered states
    evaluator.ts                # Exact decimal crossing logic (once-per-bar, close-only, every-tick)
    gapGuard.ts                 # Flags INDETERMINATE_DUE_TO_GAP when gap straddles trigger price
    deduper.ts                  # Idempotent trigger keys (alert_id + bar_open_ts + condition_seq)
    delivery/
      desktopNotifier.ts        # Native OS notification via Tauri + fallback in-app toast
      soundPlayer.ts            # Local audio alerts
      alertAuditLog.ts          # Immutable trigger history persisted via WORKSPACE_PERSISTENCE
  ```

---

### Module 8: `WORKSPACE_PERSISTENCE`
- **Single responsibility:** Atomically save, validate, schema-migrate, auto-backup, export, and restore all user state—including **`Ctrl+S` / `Cmd+S` Save All** across layouts, watchlists, drawings, indicator configs, custom scripts, alerts, settings, **and full Replay mode checkpoints/trade ledgers/bookmarks**—on the local PC without corruption.
- **Reads / depends on:** Serializable snapshots from `LAYOUT_MANAGER`, `DRAWING_TOOLS`, `INDICATOR_ENGINE`, `ALERT_SYSTEM`, `REPLAY_ENGINE` (exact `cursor_ts_utc`, speed, range, open positions, fills, `ambiguous_bar_count`, `replay_run_hash`), user preferences, local SQLite DB.
- **Outputs:** Validated hydrated state objects on startup, atomic `SaveAllReceipt` (timestamp, revision ID, item counts), versioned `.backup` snapshots, portable JSON export/import bundles, `StorageHealthReport` (disk space, last backup time, integrity check result).
- **Critical failure modes it must prevent:** Half-written/corrupt database after PC crash or power loss; losing Replay position/fills on restart; fake "Saved" indicators when disk write fails; breaking old saved workspaces when adding new features (requires numbered SQLite migrations + pre-migration automatic backup!); silently discarding unknown/future fields (must quarantine corrupt item and inform user instead of wiping the workspace); unbounded disk growth from backups.
- **Explicitly forbidden to do:** Store raw OHLC market candle history (belongs strictly to `DATA_LAYER` Parquet/DuckDB); contain business logic for rendering, indicators, or alerts; silently drop a user's drawing or script that fails validation without keeping a backup copy and notifying the user.
- **Suggested file / folder structure:**
  ```text
  src-tauri/src/persistence/
    mod.rs
    sqlite_db.rs                # WAL mode, foreign keys ON, PRAGMA integrity_check on boot
    migrations/                 # Numbered forward-only SQL migrations (0001_init.sql, ...)
    atomic_export.rs            # Write temp -> fsync -> atomic rename
    backup_manager.rs           # Rolling daily/pre-migration backups + one-click restore
    quarantine.rs               # Saves unreadable blobs intact rather than deleting them
  src/modules/workspace_persistence/
    persistenceClient.ts        # Debounced auto-save + explicit manual Save + dirty indicator
    schemaValidators.ts         # Runtime validation (Zod) before load & save
  ```

---

### Module 9: `PERFORMANCE_GUARD`
- **Single responsibility:** Monitor frame rate, memory usage, worker queue latency, and real-time tick burst rates across all open windows and apply non-destructive throttling/backpressure so the platform stays responsive even under heavy load.
- **Reads / depends on:** `requestAnimationFrame` timings, JS/Rust heap & RSS memory metrics, `indicatorWorker` queue depths, `DATA_LAYER` tick arrival rates, visible/hidden pane states from `LAYOUT_MANAGER`.
- **Outputs:** `FrameBudget` decisions (active 60fps vs throttled background pane vs coalesced tick batch), `MemoryPressureLevel` (`normal`/`elevated`/`critical`), visible performance health pill, structured diagnostic warnings.
- **Critical failure modes it must prevent:** UI freezing during crypto tick floods or 20-chart layouts; out-of-memory crash when loading 5+ years of 1-minute history across 20 panes; runaway custom Pine script hogging CPU; redrawing invisible background monitor panes every frame.
- **Explicitly forbidden to do:** Drop or falsify market candles in `DATA_LAYER`; alter OHLC highs/lows when visually summarizing distant candles (zoomed-out visual aggregation **must** preserve exact `min(low)` and `max(high)` of each bucket!); silently kill alerts or replay accuracy; hide critical warning banners.
- **Suggested file / folder structure:**
  ```text
  src/modules/performance_guard/
    metricsCollector.ts         # Rolling FPS, frame p95/p99, RAM, worker latency per pane
    frameScheduler.ts           # Coalesces high-frequency live ticks into 1 rAF repaint per visible pane
    visibilityCuller.ts         # Lowers repaint cadence on minimized/occluded panes (keeps alerts live!)
    memoryBudget.ts             # LRU cache eviction for off-screen historical panes + user warnings
    workerWatchdog.ts           # Kills hung custom script executions cleanly after timeout budget
    diagnosticsHud.tsx          # Optional lightweight status pill (hidden/minimal unless triggered)
  ```

---

## 6. Feature Parity & Tiered Scope Plan

Every major feature is explicitly assigned a tier tied directly to [PRODUCT_RULES.md](file:///home/antigravity/PRODUCT_RULES.md) (personal backtesting, Crypto + Gold/Forex, local PC, close TradingView parity, free forever, PC-only first).

### Tier 1 — Must-Ship MVP (Rock-Solid Core Backtesting & Charting Engine)
| Feature | Why Tier 1 |
|---|---|
| **Data Layer (CSV/Parquet Importer + Validation + Session Calendar + Gap Flags)** | Without verified, gap-labeled BTC & Gold data, every other feature produces unreliable results. |
| **Core Chart Engine (Candles, Bars, Line, Log/Linear/%, Multi-TF, Zoom/Pan, Crosshair, DPR-sharp)** | Core daily-driver visual interface; zero parity without pixel-stable charts. |
| **Deterministic Bar Replay (Step, Play/Pause, Speed, Jump-to-Date, Hard Look-Ahead Firewall)** | Your #1 job-to-be-done is strategy backtesting—cannot be deferred. |
| **Core Drawing Tools (Trendline, Ray, HLine, VLine, Parallel Channel, Fib Retracement, Rect, Text, Long/Short Position, Measure, Magnet, Lock, Object Tree)** | Essential for marking setups and reviewing trades inside replay. |
| **Built-in Indicator Library (Top 15 verified: SMA, EMA, WMA, VWAP, RSI, MACD, BB, ATR, Stoch, ADX, Supertrend, Ichimoku, Pivots, Volume, Donchian)** | Covers the majority of crypto/gold strategies with exact reference validation. |
| **Multi-Chart Layouts (1×1, 1×2, 2×1, 2×2 with Symbol/TF/Crosshair/Replay Sync)** | Needed immediately to backtest HTF + LTF together (e.g., 4H/1H/15m/5m Gold). |
| **Workspace Persistence (Atomic SQLite, Watchlists, Drawings, Layouts, Auto-Backup)** | Work must survive restarts and crashes from Day 1. |
| **Performance Guard (Tick Batching, Frame Budget, Worker Watchdog, Memory Warnings)** | Required early so large local history files never freeze the PC app. |

### Tier 2 — Strong v1 (Full Daily-Driver TradingView Replacement)
| Feature | Why Tier 2 |
|---|---|
| **Custom Pine-Like Scripting Engine + Editor + Strategy Tester (Equity Curve, Drawdown, Profit Factor, Trade List) + Repaint Auditor** | Delivers full close-parity custom strategy backtesting once the core chart/replay/indicator contract is rock-solid. |
| **Live Real-Time Feeds (Pluggable Crypto WS + FX/Gold Feed Adapter + Stale-Feed Detection)** | Lets you move seamlessly from historical backtest to live forward-testing on the same charts. |
| **Full Multi-Monitor Pop-Out Windows + Display Recovery + 8-Chart Grids** | Essential for multi-screen PC setups while keeping Tier 1 simpler to verify first. |
| **Full Alert System (Price, Indicator, Drawing-Line Alerts + Desktop Notifications + Gap Guard + Audit Log)** | Critical for live forward-testing once real-time feeds are active. |
| **Replay Paper-Trading Broker (Explicit Spread, Slippage, Swap/Commission, Journal Notes, Screenshot Capture)** | Bridges chart replay into auditable personal strategy statistics. |
| **Extended Drawing Suite (Pitchfork, Fib Extension/Time, Gann Box, Anchored VWAP, Brush/Highlighter, Callouts, Drawing Templates, Sync Drawings Across Layout)** | Completes close TradingView parity for power markup. |
| **Full TradingView Hotkey Map & Quick Symbol Search (`/` or typing ticker)** | Locks in muscle-memory parity. |

### Tier 3 — Advanced / Later (Power-User & Post-PC Expansion)
| Feature | Why Tier 3 |
|---|---|
| **Historical Order-Book / Tick-Replay Visualization & Footprint/Cluster Charts** | Only meaningful when real L2/tick historical data is loaded; never fabricated from OHLC. |
| **Volume Profile (Visible Range / Fixed Range / Session Profile)** | High value, but builds on top of solid intraday data and Canvas layers. |
| **Walk-Forward / Parameter Sweep Optimizer (with Overfitting Warnings)** | Great backtesting power tool once Pine-like strategy runner is validated. |
| **Indicator-on-Indicator Visual Chaining & Advanced Chart Types (Renko, Kagi, Point & Figure — visibly flagged synthetic)** | Nice-to-have; synthetic chart types carry high backtest confusion risk if added too early. |
| **Mobile / Tablet Companion View (Read-only Local Network / Optional Sync)** | Explicitly deferred by `PRODUCT_RULES.md` until PC version is complete. |
| **Encrypted Optional Cloud Backup (strictly opt-in)** | Local backup covers PC-only use; cloud stays optional later. |

---

## 7. Phased Build Plan (With Plain-English Owner Gates)

> Every phase ends with **automated tests passing + a plain-English demo checklist for your sign-off** before the next phase starts.

| Phase | Scope | Exit Gate (Cannot Advance Until Passed) |
|---|---|---|
| **Phase 0: Foundation & Contracts** | Repo setup (Tauri v2 + React + TS strict + Rust + Vitest + Playwright), `src/contracts/`, SQLite migrations, DuckDB/Parquet smoke test, CI verification script. | Clean boot on target PC; `cargo test` + `vitest` green; crash-safe SQLite integrity check passes. |
| **Phase 1: Data Truth Layer** | `DATA_LAYER` CSV/Parquet importer, `CalendarSpec` (BTC 24/7 + XAUUSD/FX DST/weekend calendar), OHLC validator, HTF aggregator, gap detector, import audit UI. | Sample BTC & Gold history imports with exact batch hashes; injected missing Tuesday bar flagged `MISSING_DATA_GAP`; weekend closed hours flagged `EXPECTED_CLOSED_SESSION`. |
| **Phase 2: Pixel-Stable Chart Engine + Persistence** | `CHART_ENGINE` (Canvas 2D layers, multi-TF, zoom/pan, crosshair, gap/partial badges), `WORKSPACE_PERSISTENCE` (watchlists, auto-save, backup/restore), basic `PERFORMANCE_GUARD`. | Golden screenshot diff passes at 1× and 2× DPR across zoom/timeframes; kill-process recovery leaves zero corrupted workspaces. |
| **Phase 3: Replay Engine + Drawings + Core Indicators (MVP Complete)** | `REPLAY_ENGINE` (hard look-ahead wall, step/play/speed/jump), `DRAWING_TOOLS` (Tier 1 suite + object tree + undo/redo), `INDICATOR_ENGINE` (15 built-ins verified vs reference CSVs), `LAYOUT_MANAGER` (up to 2×2 synced grids). | Zero-look-ahead test passes; replay determinism hash matches across 1×/5×/50× speeds; all 15 indicators pass tolerance tests; drawings survive zoom/TF/reload. **→ Tier 1 MVP Ready for Your Daily Backtesting.** |
| **Phase 4: Pine-Like Scripting & Strategy Tester** | Lexer/parser/AST/type checker, sandboxed worker VM, repaint auditor, code editor w/ live errors, strategy equity/drawdown/metrics + explicit FX/Gold spread/fee config. | Reference scripts match expected trades/metrics; malicious infinite-loop script terminates cleanly without UI freeze; repainting script triggers visible warning badge. |
| **Phase 5: Live Feeds, Alerts & Multi-Monitor (Strong v1 Complete)** | Pluggable Crypto WS + FX/Gold live adapter, stale-feed detection, `ALERT_SYSTEM` (price/indicator/drawing + OS notify + gap guard + dedupe), native multi-monitor pop-outs + display recovery, 8-chart grids, full hotkeys & extended drawings. | Disconnect simulation triggers `STALE_FEED` + blocks false alerts; multi-monitor sync stays locked under rapid symbol/TF switches; 20-chart stress test passes. **→ Strong v1 Ready.** |
| **Phase 6: Advanced Power Features (Tier 3)** | Only built after Strong v1 daily use: Footprint/Order-Book replay (real tick/L2 data only), Volume Profile, Parameter Sweep, optional Mobile/Tablet companion. | Separately scoped & approved before starting. |

---

## 8. Testing & Verification Plan (Exact Pass/Fail Criteria)

No public, daily-driver, or phase-complete milestone passes unless **every applicable row below is green**.

| Critical Path | Verification Method | Exact Pass / Fail Criteria |
|---|---|---|
| **1. Pixel-Stable Chart Rendering** | Automated Playwright screenshot comparison + synthetic geometric chart fixtures at 100%, 125%, 150%, 200% DPR across `1m`, `15m`, `1h`, `4h`, `1D` and 5 zoom levels. | **PASS:** 0px horizontal drift of candle centers from time-axis tick marks; 0 blurry double-pixel wicks on integer-aligned bars; 0 missing/clipped high/low wicks; 0 NaN/blank frames during 1,000 automated wheel-zoom/pan cycles. **FAIL:** Any bar wick vanishes, shifts ≥1px on redraw without viewport change, or overlaps price scale. |
| **2. Zero-Look-Ahead & Deterministic Replay** | **Mutation Poison Test:** Run replay on Dataset A up to timestamp $T$. Clone Dataset A, wildly mutate every candle strictly *after* $T$ (Dataset B), rerun replay up to $T$. Also replay at 1×, 5×, 50×, and manual step-by-step. | **PASS:** `replay_run_hash`, every visible OHLC value, every indicator value, and every simulated fill up to $T$ are **100% bit-for-bit identical** across Dataset A vs B and across all replay speeds. **FAIL:** Even a 1-tick difference in any candle, indicator, or fill. |
| **3. Data Integrity & Gap Honesty** | Corrupt test fixtures containing: (a) `high < low`, (b) duplicate timestamp, (c) missing Wednesday 10:00 candle in XAUUSD, (d) normal Saturday closure in XAUUSD, (e) mixed venue merge attempt, (f) missing volume column. | **PASS:** Importer rejects (a) & quarantines with line number; flags (b) loudly; marks (c) `MISSING_DATA_GAP` with visible chart warning band; marks (d) `EXPECTED_CLOSED_SESSION`; blocks (e) without explicit user override; shows volume `N/A` for (f). **FAIL:** Any missing bar silently filled or Saturday flagged as data corruption. |
| **4. Multi-Layout & Multi-Monitor Sync** | Automated E2E harness spawning 4 panes across 2 simulated monitors (plus manual dual-monitor check) firing 500 rapid symbol/TF/crosshair/replay-cursor changes; then unplugging/removing Monitor 2 metadata. | **PASS:** 100% of linked panes converge to identical symbol/timestamp/cursor within **≤ 150ms** (0 infinite loops, 0 stale panes); unlinked panes remain unchanged; closed Monitor 2 window safely returns to Monitor 1 visible bounds. **FAIL:** Any linked pane shows mismatched symbol/time after settling or any window is unreachable off-screen. |
| **5. Drawing Persistence & Anchoring** | Create 15 drawing types (including Fib, Channel, Long/Short Position, Trendline, Measure) across Crypto & Gold; zoom 10× in/out; switch `1m` → `15m` → `1h` → `1D` → `1m`; force-close and reload app. | **PASS:** Every drawing's stored `(utc_ts, scaled_price)` is **exact (0 drift)** before and after reload/TF change; locked drawings ignore 100% of drag/delete attempts; Fib & Position measurements match hand-computed decimal reference to **0 decimal error**. **FAIL:** Any anchor drifts ≥1 tick/bar or disappears after reload. |
| **6. Indicator Accuracy vs. Reference** | Golden CSV reference suite comparing all 15 built-ins (and core Pine stdlib) across ≥ 2,000 BTC & Gold bars (including gaps and post-weekend opens) against independently verified reference outputs (TradingView CSV export / TA-Lib reference). | **PASS:** Absolute difference `<= 1e-6` for dimensionless ratios/prices or `<= 0.5 * tick_size` on price-scale overlays after standard warm-up period; exact match on gap-handling rules; repainting test script triggers `REPAINT_RISK` badge 100% of the time. **FAIL:** Exceeding tolerance or failing to warn on look-ahead script. |
| **7. Alert Reliability & Gap Guard** | Simulated tick/bar streams with (a) exact touch & cross, (b) 100 rapid ticks inside 1 bar (`once_per_bar`), (c) 60s stale feed, (d) gap jumping over trigger price, (e) active Replay session. | **PASS:** Triggered **exactly 1 time** in (b); **0 false alerts** during (c) with `STALE_FEED` warning logged; (d) logs `INDETERMINATE_DUE_TO_GAP`; (e) labels alert `REPLAY_SIM_ALERT` and never fires live sound/banner as a real market alert. **FAIL:** Missed valid cross, duplicate firing, or silent alert failure. |
| **8. Crash-Safe Persistence** | Kill app process (`SIGKILL`/forced close) mid-save 25 times during automated workspace writes; load an older schema v1 backup file into schema v2 build. | **PASS:** `PRAGMA integrity_check` returns `ok` 25/25 times; last valid state recovers intact with zero silent drawing/layout loss; v1→v2 migration auto-backs up v1 first and migrates 100% cleanly. **FAIL:** Any corrupted DB or vanished drawing/watchlist. |
| **9. 20-Chart Stress Test** | Open **20 simultaneous chart panes** (BTC & XAUUSD, mix of `1m`/`5m`/`15m`/`1h`/`4h`), **500,000+ historical bars loaded locally**, **5 heavy indicators per pane (100 indicator instances total)**, continuous Replay running on 4 synced panes + simulated 50 ticks/sec burst on live panes, sustained for **30 minutes**. | **PASS:** Active focused pane maintains **≥ 55 FPS avg (p95 frame ≤ 25ms)**; replay step stays responsive (**≤ 50ms**); memory plateaus with **< 5% growth** between minute 10 and minute 30 (no memory leak); **0 crashes, 0 UI freezes > 250ms, 0 dropped OHLC extremes**. **FAIL:** OOM crash, continuous RAM climb, freeze > 250ms, or corrupted replay sync. |

---

## 9. Risk & Failure-Mode Register

> Every major failure is treated as potential **false confidence / capital loss**. Silent failure is strictly disallowed.

| Risk Area | What Can Go Wrong | How System Detects It | How It Fails Safely (Never Silently) | How You Are Informed |
|---|---|---|---|---|
| **Replay Look-Ahead Bias** | A script, HTF aggregator, or magnet snap accidentally reads future bars past `cursor_ts`, making a losing strategy look wildly profitable. | Compile-time hard interface separation (`VisibleDataWindow` only) + automated mutation-poison test (`Dataset A` vs mutated `Dataset B`) + runtime assertion checking `bar.open_time_utc <= cursor_ts`. | Immediately throws a pane-level `LOOKAHEAD_VIOLATION` error, halts Replay playback, and marks the replay/backtest run `INVALID`. | Full-width red banner on the affected pane + replay log marked `INVALID — DO NOT TRUST`. |
| **Replay Intrabar Fill Illusion** | Strategy hits both Stop-Loss and Take-Profit inside the same 1-minute or 1-hour OHLC bar; naive simulator assumes TP hit first. | `simBroker.ts` detects `bar.low <= sl && bar.high >= tp` on OHLC-only data (when tick data is unavailable). | Applies explicit configurable conservative policy (default: **worst-case SL first**), increments `ambiguous_bar_count`, and refuses to hide ambiguity. | Persistent pill in Strategy Tester: `⚠️ X ambiguous intrabar fills (conservative SL-first applied)`. |
| **Data Gaps & Venue Mixing** | Missing Tuesday Gold candle silently forward-filled; weekend closes treated as errors; Binance BTC mixed with Coinbase BTC. | `gap_detector.ts` compares timestamps against `CalendarSpec`; `validator.ts` enforces single `venue` per series + `source_batch_id` hash. | Never interpolates or fills. Blocks mixed-venue merges unless explicitly duplicated into separate labeled series. Flags `partial_bar` on incomplete HTF bars. | Hatched amber/red `DATA GAP` band directly on chart + header tooltip listing exact missing UTC window & venue name. |
| **Indicator Repainting / HTF Leak** | Custom Pine-like script uses `lookahead_on`, unconfirmed HTF close, or intra-bar state (`varip`), changing past signals after the bar closes. | `repaintAuditor.ts` performs static AST inspection + automated closed-bar vs live-bar diff test. | Still runs only inside explicit user sandbox if allowed, **never** silently labeled clean; blocks tagging a strategy result as `Verified Backtest`. | Amber shield badge next to indicator name (`REPAINT RISK`) with clickable plain-English explanation of the exact script line. |
| **FX/Gold Spread & Rollover Blindness** | Backtesting Gold scalping on mid-price with zero spread/fees produces fake profits that lose live. | `simBroker.ts` & Strategy Tester validate `ExecutionCostConfig` before executing a run. | Refuses to run with an implicit silent `0`—requires explicit spread/commission/slippage profile (or explicitly labeled `GROSS / NO-COST SIMULATION` mode). | Always-visible cost strip on Strategy Tester header (e.g., `Spread: 20 pts | Fee: $7/lot | Slip: 5 pts`). |
| **Alert Miss, False Fire, or Replay Leak** | Feed drops and reconnects past a trigger level; stale price triggers alert; replay playback screams desktop alarms as if live. | `FeedHealthStatus` gate + `gapGuard.ts` + strict `mode === 'live'` check + idempotent `deduper.ts`. | Suppresses live alert on `STALE_FEED`; records `INDETERMINATE_DUE_TO_GAP` when a gap crosses a price level; sandboxes replay alerts strictly as simulated logs. | In-app toast + persistent alert audit log row showing exact reason (`STALE`, `GAP`, `LIVE`, or `REPLAY SIM`). |
| **Multi-Layout / Monitor Desync** | Rapid clicking causes Pane B to show stale symbol or Monitor 2 window gets stranded after unplugging external monitor. | Monotonic `sync_seq` version numbers on `SyncBus` + periodic window bounds check against active OS display list. | Drops stale out-of-order sync events, forces reconciliation to master `sync_seq`, and clamps orphaned windows back to primary display. | Brief inline status chip if a pane resynced or a pop-out window was recovered onto primary monitor. |
| **Local Persistence Corruption** | Power cut / forced shutdown corrupts SQLite file, or an app update changes a saved drawing format. | `PRAGMA integrity_check` on startup + Zod runtime validation on every loaded object + versioned migrations. | Never overwrites good backups. Copies corrupt blob to `quarantine/` untouched, falls back to latest valid rolling backup, and isolates broken item. | Startup recovery modal explaining in plain English what happened, which backup was restored, and where quarantined data is safely kept. |
| **Runaway Custom Script / OOM** | Infinite `while` loop or massive array inside a user Pine script freezes the UI or drains PC RAM. | `workerWatchdog.ts` heartbeat + step/memory ceiling inside isolated worker. | Terminates only that script worker—other charts, replay, and drawings remain 100% responsive. | Error chip on that indicator legend with exact timeout/line info and a one-click `Edit Script` button. |

---

## 10. Final Self-Check (Mandatory Answers)

### 1. Does every module still have exactly one clear responsibility?
**Yes.** Each of the 9 modules owns one non-overlapping job: `DATA_LAYER` (verified market truth), `REPLAY_ENGINE` (zero-look-ahead time barrier & replay ledger), `CHART_ENGINE` (Canvas rendering & coordinates), `DRAWING_TOOLS` (market-anchored annotations & measurements), `INDICATOR_ENGINE` (indicator math, Pine-like VM & repaint audit), `LAYOUT_MANAGER` (grids, multi-monitor windows & sync bus), `ALERT_SYSTEM` (deterministic alert evaluation & delivery), `WORKSPACE_PERSISTENCE` (crash-safe local state storage), and `PERFORMANCE_GUARD` (non-destructive UI/RAM/worker protection).

### 2. Can any module invent or silently alter market data?
**No.** Only `DATA_LAYER` can write raw market records, and it requires an OHLC-valid record with `venue`, `symbol`, `price_basis`, `open_time_utc`, and `source_batch_id`. All other 8 modules receive frozen read-only snapshots. Missing bars become explicit `MISSING_DATA_GAP` or `EXPECTED_CLOSED_SESSION` objects—never filled candles. Even `PERFORMANCE_GUARD` is forbidden from dropping highs/lows during visual zoom-out.

### 3. Is replay mode completely free of look-ahead bias?
**By architectural design, yes—and continuously proven by test.** Every replay pane is cut off from direct `DATA_LAYER` reads and receives data exclusively through `REPLAY_ENGINE`'s `VisibleDataWindow`, which clips base bars and forming higher-timeframe bars strictly at `cursor_ts_utc`. Any change to future bars is proven invisible by the automated **Mutation Poison Test**. *(One honest caveat documented clearly: if you backtest using OHLC-only bars instead of tick data, intrabar ordering between SL and TP is unknowable; our system handles that transparently with conservative worst-case SL-first filling and an explicit warning count.)*

### 4. Would a new engineer understand the architecture without tribal knowledge?
**Yes.** Between [PRODUCT_RULES.md](file:///home/antigravity/PRODUCT_RULES.md) (plain-English product constraints), this blueprint (`SYSTEM_BLUEPRINT.md`), the strictly typed `src/contracts/` schemas, numbered SQLite migrations, exact folder trees per module, and automated golden-fixture tests, any engineer or future AI coding agent can pick up a single module and build or debug it safely without guessing hidden rules.

### 5. What is the single most likely way this platform could still feel “broken” or untrustworthy to a serious trader?
**Subtle price/candle mismatch versus TradingView for the exact same ticker.** On Crypto (e.g., Binance vs Bybit BTCUSDT) and especially on **Gold (`XAUUSD`)**, two reputable brokers often show slightly different wicks, daily candle close times (UTC midnight vs NY 17:00 rollover), and spreads. If a trader opens our chart side-by-side with TradingView and sees a different daily candle or slightly different RSI because of a different feed or session boundary, their trust collapses immediately—even if our code has zero bugs! That is why **venue labeling, session-anchor alignment (`1D` rollover setting), and explicit `bid`/`ask`/`mid`/`last` badges** are non-negotiable from Day 1.

---

## WHY THIS COULD FAIL (And Concrete Mitigations)

| # | Concrete Failure Risk | Why It Happens in Real Projects | Concrete Mitigation Baked Into This Plan |
|---|---|---|---|
| **1** | **Scope Creep / Never Finishing Parity** | Cloning *every* obscure TradingView feature at once stalls engineering before backtesting is even usable. | Strict 3-tier gate: ship **Tier 1 MVP** (verified BTC/Gold data + crisp chart + replay + drawings + 15 indicators + 2×2 sync) and verify it in real daily backtesting **before** starting Pine scripting, multi-monitor, or Tier 3 extras. |
| **2** | **Bad or Incomplete Free Historical Gold/FX Data** | Free Forex/Gold feeds often have missing minutes, wide synthetic spreads, or inconsistent DST timestamps—poisoning backtests silently. | `DATA_LAYER` enforces explicit `quality_flag` & `MISSING_DATA_GAP` visibility from Day 1, plus pluggable CSV/Parquet import so you can drop in trusted Dukascopy/broker history immediately and upgrade later without rewriting a single module. |
| **3** | **Pine Script Compatibility Gaps** | TradingView's Pine Script v5/v6 has hundreds of edge cases (`var`, `varip`, `request.security`, series vs simple types, implicit casting). Half-baked compatibility causes confusing silent differences. | Build the Pine-like VM cleanly in Phase 4 around **strictly tested core semantics**, verify every `ta.*` and `strategy.*` function against golden reference CSVs, fail loudly on unsupported syntax (exact line error—never guess!), and explicitly list supported vs unsupported Pine features in the editor. |
| **4** | **Charting Performance Bottleneck Under Heavy Replay + 20 Charts** | React re-rendering on every tick or repainting all candles on every mouse move destroys frame rate. | React **never** draws candles or tracks crosshair pixels. Isolated Canvas 2D layers (separate crosshair layer!), off-thread indicator worker, and `PERFORMANCE_GUARD` tick coalescing enforced from Phase 2, proven by the 20-chart / 500k-bar / 30-minute stress gate. |
| **5** | **Silent Backtest Self-Deception (Costs & Overfitting)** | Replaying historical BTC/Gold with zero fees/spread, ignoring intrabar ambiguity, or tuning parameters until history looks perfect creates false confidence. | Mandatory explicit `ExecutionCostConfig`, conservative worst-case SL-first intrabar conflict flag, `REPAINT_RISK` static audit badges, and explicit `GROSS / NO-COST` watermark if the user intentionally zeros costs. |
| **6** | **AI-Built Codebase Drift Across Long Sessions** | Without rigid contracts and automated gates, later phases accidentally shortcut earlier invariants (e.g., querying `DATA_LAYER` directly inside a UI component). | Keep `PRODUCT_RULES.md` + `SYSTEM_BLUEPRINT.md` at repo root, enforce strict TypeScript + Rust compiler checks, run module-boundary lint checks and the Mutation Poison look-ahead test on **every** phase gate before advancing. |
| **7** | **PC Hardware / Disk Space Limits** | Multi-year 1-minute or tick histories for dozens of Crypto & FX pairs plus rolling backups can consume tens of gigabytes. | Partitioned compressed **Parquet** storage, rolling backup rotation with configurable retention, LRU cache eviction for closed panes, and explicit disk-usage status inside `WORKSPACE_PERSISTENCE`. |
