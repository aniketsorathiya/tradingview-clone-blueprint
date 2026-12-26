# Meridian Chart

Local-first, PC-only, TradingView-parity charting and strategy backtesting platform built for **Crypto (24/7)** and **Forex / Spot Metals (DST-aware NY 17:00 rollover, e.g., XAUUSD / Gold)**.

## Core Rules (Read First)
1. **[PRODUCT_RULES.md](./PRODUCT_RULES.md)** — Locked plain-English rules (`#1 Priority: Replay Mode`, `Ctrl+S` Save All, zero invented prices, personal/free forever, PC-only first).
2. **[SYSTEM_BLUEPRINT.md](./SYSTEM_BLUEPRINT.md)** — Complete architecture, 9 module cards, risk register, and verification criteria.

## What Is Built & Verified Across All 9 Modules
| Module | Location | What's Implemented |
|---|---|---|
| **`DATA_LAYER`** | `crates/core_backend/src/data_layer/` + `src/modules/data_layer/` | **Dukascopy Forex & Spot Metals** (`dukascopy_adapter.rs`, `dukascopy.ts`, `scripts/fetch_dukascopy.py` — 0-indexed month URLs, 20-byte ticks & 24-byte `O,C,L,H` 1m `.bi5` decoders, `DD.MM.YYYY GMT` CSV support, exact `3`/`5` point scales), DST-aware NY 17:00 rollover calendar, gap detector, HTF aggregator (`partial_bar`), exact decimal CSV importer, Snappy Apache Parquet store + SHA-256 hashes |
| **`REPLAY_ENGINE`** (**#1 Priority**) | `src/modules/replay_engine/replayEngine.ts` | Hard `VisibleDataWindow` look-ahead firewall (`open_time_utc <= cursor_ts_utc`), deterministic playback across speeds, step forward/back/jump/play/pause (`Space`, `←`, `→`), clipped forming HTF bars, scrubber, clickable Pins/Bookmarks panel, explicit spread/slippage/fee costs, conservative **SL-first** intrabar ambiguity flag, paper-trading ledger, exact `Ctrl+S` checkpoint resume |
| **`CHART_ENGINE`** | `src/modules/chart_engine/` | Custom DPR-aware HTML5 Canvas 2D renderer (Candles, Hollow, Bars, Line, Area, Heikin Ashi badged `SYNTHETIC`), dedicated bottom **oscillator sub-pane** (`RSI`, `MACD` hist/signal, `ATR`, `Stoch`, `ADX`), crosshair price & time axis tags, live rubber-band drawing preview, hatched `DATA GAP` bands, `REPLAY — NO LOOK-AHEAD` & `REPAINT RISK` badges |
| **`DRAWING_TOOLS`** | `src/modules/drawing_tools/drawingEngine.ts` | 14 drawing tools (incl. `extended_line` & `fib_extension`) anchored to `(utc_ts, scaled_price)`, direct chart click-to-select, `Delete` key, Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), replay-safe magnet snap, Object Tree (visibility, lock/unlock, blocked delete), R:R label, `%` & bar-count Measure |
| **`INDICATOR_ENGINE`** | `src/modules/indicator_engine/` | All 15 built-ins (`SMA`, `EMA`, `WMA`, `VWAP`, `RSI`, `MACD`, `Bollinger Bands`, `ATR`, `Stochastic`, `ADX`, `Supertrend`, `Ichimoku`, `Standard Pivots`, `Volume`, `Donchian`) + sandboxed **Pine-like Script Editor & Strategy Tester** (inline comments, `ta.wma`, `hline`, `strategy.close`, oscillator pane routing, static **repaint auditor** & watchdog) |
| **`LAYOUT_MANAGER`** | `src/modules/layout_manager/syncBus.ts` | `1×1`, `1×2`, `2×1`, `2×2` interactive synced grids (ready up to `4×2` / 8 panes), loop-free `SyncBus` (`sync_seq`), multi-monitor disconnected-display recovery |
| **`ALERT_SYSTEM`** | `src/modules/alert_system/alertEngine.ts` | Exact decimal crossing rules, dedupe keys (`once`, `once_per_bar`, `every_tick`), manual & auto-play Replay alert evaluation, delete button, unique audit log keys, `SUPPRESSED_STALE_FEED`, `INDETERMINATE_DUE_TO_GAP`, and `REPLAY_SIM_ALERT` isolation |
| **`WORKSPACE_PERSISTENCE`** | `crates/core_backend/src/persistence/` + `src/modules/workspace_persistence/` | SQLite `WAL` mode (`synchronous=FULL`, `foreign_keys=ON`, startup `PRAGMA integrity_check`), forward-only migrations (`0001_init` + `0002_replay_sessions` with automatic pre-migration backup), atomic single-transaction **`Ctrl+S` / `Cmd+S` Save All**, honest browser-local fallback labeled `(Browser)`, portable `.meridian.json` **Export & Restore** |
| **`PERFORMANCE_GUARD`** | `src/modules/performance_guard/performanceGuard.ts` | FPS / p95 frame collector, memory pressure monitor, non-destructive min/max-preserving visual envelope (proven across 50,000 bars), script watchdog timeout |
| **`TRADING_JOURNAL`** | `src/modules/trading_journal/` | High-contrast dark-mode **Trading Journal & Visual Analytics Dashboard** (`#08090a`–`#121417`, `tabular-nums`, zero layout shift): 6 tabs (`Overview`, `Positions`, `Activity`, `Setups`, `Analytics`, `Accounts`), asymmetric left rail (win-rate ring, telemetry, best/worst cards, breakdowns) + right stage (`Calendar` Daily/Monthly with 2×2 micro-metric footer & drill-down slide-over drawer, `PnL chart` equity + underwater drawdown + R/P&L histograms, `Matrix` cross-tabs), multi-file CSV batch import with column mapping & MT5/Dukascopy timestamps, **Executed vs. Benchmark/Backtest** slippage drift, **Prop-Firm Risk Guardrails** (daily loss limit, weekly cap, max trades/day, 1R baseline), Replay trade sync, static HTML/PDF export, persisted atomically via **`Ctrl+S`** |

## Run Locally, Fetch Real Dukascopy Data & Verify
```bash
# Optional CLI fetch for real historical Dukascopy 1m BID candles (Python 3 stdlib only, zero extra deps):
python3 scripts/fetch_dukascopy.py --symbol XAUUSD --start 2026-12-14 --end 2026-12-18 --basis BID --out .local_data/XAUUSD_BID_1m.csv
python3 scripts/fetch_dukascopy.py --symbol EURUSD --start 2026-12-14 --end 2026-12-18 --basis BID --out .local_data/EURUSD_BID_1m.csv

# Run the full verification gate (TypeScript strict + Vitest + Vite build + Rust core_backend)
bash scripts/verify_all.sh

# Run Playwright headless Chrome E2E tests (Chart/Replay/Direct Fetch + Trading Journal)
pnpm test:e2e

# Start the local webview workstation dev server
pnpm dev
```
*(When packaging as a native PC executable via Tauri v2, run `cargo tauri build` on Windows with WebView2, macOS, or Linux with `libwebkit2gtk-4.1-dev`.)*

## Sample Trading Journal CSV Fixtures
- `tests/fixtures/sample_journal_trades.csv` — 24 multi-source sample trades (`XAUUSD`, `EURUSD`, `GBPUSD`, `USDJPY`, `BTCUSDT`) across `2026-11` and `2026-12`, including a prop-firm guardrail breach day (`2026-12-10`).
- `tests/fixtures/sample_benchmark_trades.csv` — 7 matching Dukascopy-style benchmark rows for testing *Executed vs. Benchmark* slippage drift.
*(Neither fixture is auto-loaded into the live UI; upload them explicitly from **Journal → Import CSV(s)**.)*

## Honest Environment & Scope Notes
- **Desktop binary compilation (`src-tauri/`):** Not compiled in this headless Linux VM because `webkit2gtk-4.1` is absent; `crates/core_backend` and the full React/TS workstation both compile and pass all automated tests here.
- **Direct provider loading (no Fetch Data modal):** On startup, the workstation automatically loads live candles directly via `TWELVEDATA_API_KEY` (falling back to public Binance Spot when unconfigured). Switch pairs via **Symbol Search** or the **Watchlist**, and change timeframes to refresh directly from Dukascopy (Forex/Metals, no key), Binance Spot (Crypto, no key), Twelve Data (server-side `TWELVEDATA_API_KEY` in `.env.local`), or **CryptoHFTData** (hourly ZSTD Parquet tick trades, real `is_buyer_maker` order flow / CVD, L2 order book snapshots, Funding Rate, Open Interest, and Liquidations; optional `CRYPTOHFTDATA_API_KEY` in `.env.local`). Optional `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, and `DISCORD_WEBHOOK_URL` live strictly inside `.env.local` and are never exposed to client JS.
- **Theme Studio (15 Editable Presets):** Switch between all 15 built-in presets (TradingView Classic Dark, Cyberpunk Premium, Mono, Blue & Orange, Catppuccin Mocha/Macchiato/Frappe/Latte, Nord, Dracula, Gruvbox Dark, Solarized Dark, High Contrast OLED, Gold/Obsidian, Matrix Phosphor), customize any color live, reset/duplicate/delete themes, and import/export JSON.
- **Advanced Features & Toggles (**Chart Settings → Overlays & Features**):**
  - Direct on-canvas drawing anchor drag/resize handles (`Ctrl+Drag` clone, `Shift+Drag` H/V lock), **price-axis & time-axis drag-zoom**, and **free 2D chart panning**
  - Paper Orders & DOM Ladder wired directly into Replay execution (Limit/Stop/Market, partial **TP1/TP2/TP3**, 1-click **Break-Even**, monotonic **Trailing Stop**, draggable Entry/SL/TP & Alert lines on canvas, worst-case **SL-first** OCO) + 1-click **Sync Closed → Journal**
  - True Multi-Timeframe Synced Replay (per-pane timeframe selector strictly aggregated from closed Replay bars)
  - DST-aware **Trading Sessions** (Asian, London, NY), **Killzones**, **PDH/PDL**, **PWH/PWL**, and **ORB**
  - **Visible-Range Volume Profile**, **Anchored VWAP** (±1σ/±2σ), and **Fixed-Range Volume Profile** (`POC`/`VAH`/`VAL` strictly from reported volume — shows `N/A` if feed lacks volume)
  - Non-repainting **Smart Money Concepts** (confirmed Swings, `BOS`/`CHoCH`, `FVG`, Order Blocks)
  - **Classic Drawing Tools & Magnet Strength:** `Gann Fan`, `Bars Pattern` (Ghost Copy), weak/strong Magnet snapping
  - CryptoHFTData **Order Flow / CVD** sub-pane, **Footprint delta badges**, **Historical L2 Order Book**, **Funding / Open Interest** sub-pane, and **Liquidation markers**
  - **Live WebSocket Streaming** (Binance Spot kline WS with honest `LIVE` / `RECONNECTING` / `STALE` status pill)
  - **Dual-Symbol Comparison (% Overlay)** & **Rolling Pearson Correlation** sub-pane (aligned strictly by UTC timestamp)
  - **MTF Trend Matrix Widget** (`5m`/`15m`/`1h`/`4h`/`1d` × `EMA 9/21`, `RSI(14)`, `Supertrend`, `Structure` from closed bars)
  - **Blind Replay Practice Mode** (masks symbol/venue/watermark/time-axis with 1-click `Reveal`)
  - **Prop-Firm Challenge Simulator** (profit target, daily loss limit, static/trailing max DD, min trading days, `ACTIVE`/`PASSED`/`FAILED`)
  - **Interactive Post-Trade Replay Review Card** (exact MAE/MFE excursions, Setup/Emotion tags, notes, checklist %, exit PNG snapshot → Trading Journal)
  - **Session Playbook & Pre-Trade Checklist** (stamps adherence `%` onto every paper order & journal entry)
  - **Pine Strategy Optimizer** (70% IS / 30% OOS) + **Session/Weekday Filter** + deterministic **500-run Monte Carlo Stress Tester** (`P5`/`P50`/`P95`, DD, Risk of Ruin %)
  - **Annotated Replay HTML Report Export** (standalone dark-mode report with inline SVG equity curve, prop status, MAE/MFE, tags, notes, and embedded exit PNG snapshots)
  - **Offline Historical Cache** (IndexedDB), **Economic News CSV** flags + Replay high-impact auto-pause, **Risk-Based Position Sizer**, **Web Audio Chime & Webhook Alerts** (`GET /api/webhook-status`, `POST /api/send-alert-webhook`)
  - **Heikin-Ashi** & **Renko (Derived)** bar builders (badged honestly as derived)
  - **Installable PWA** (`public/manifest.json`, `public/sw.js` — never caches `/api/`), **Mobile Quick-Draw floating bar**, and responsive layouts (`<= 1380px`, `<= 1024px`, `<= 720px`)
- **Zero invented market data or fake trades:** Missing volume, L2, news, derivatives, or unconfigured webhooks stay honestly empty or `N/A`.
