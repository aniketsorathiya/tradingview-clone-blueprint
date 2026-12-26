# Meridian Chart

[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)](https://vite.dev/)
[![Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![Vitest](https://img.shields.io/badge/Vitest-92%20tests-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)
[![Playwright](https://img.shields.io/badge/Playwright-11%20E2E-2EAD33?logo=playwright&logoColor=white)](https://playwright.dev/)

A **local-first, TradingView-parity charting, bar replay backtesting, and trading journal platform** built for **Crypto (24/7)** and **Forex / Spot Metals (DST-aware NY 17:00 rollover, e.g., `XAUUSD`, `EURUSD`, `GBPUSD`, `USDJPY`, `BTCUSDT`)**.

> **Core Principle:** Zero invented prices, zero fake volume, zero look-ahead bias in Replay Mode, and all API keys kept strictly server-side.

See [PRODUCT_RULES.md](./PRODUCT_RULES.md) and [SYSTEM_BLUEPRINT.md](./SYSTEM_BLUEPRINT.md) for the locked product rules and full architecture specification.

---

## Key Features

### Charting Engine & Workspace
- **Custom DPR-aware HTML5 Canvas 2D renderer** supporting `Candles`, `Hollow Candles`, `Bars`, `Line`, `Area`, `Heikin Ashi` (badged derived), and `Renko` (badged derived).
- **Smooth navigation:** Free 2D central panning, price-axis vertical drag-zoom (`AUTO` reset + double-click/tap), time-axis horizontal drag-zoom, `Linear` / `Log` / `%` / inverted price scales, pinch-to-zoom on touch screens, and auto-reset to latest candle/price on pair/timeframe switches.
- **Multi-chart layouts:** Synced `1×1`, `1×2`, `2×1`, and `2×2` grids via loop-free `SyncBus` (`symbol`, `timeframe`, `crosshair`, `time_range`, `replay_clock`).
- **Top Toolbar controls:** Symbol Search, CSV import, Timeframes (`1m`–`1d`) with star pinning + `+Res` custom resolution dialog, Chart Style selector with star pinning, Compare Symbols (`⊕`), unhidden Price Scale Mode, Indicators shortcut, Layout Grid, Quick Search (`Ctrl+K`), Undo/Redo, Bar Replay control strip (`Play/Pause`, `Step`, `0.1x–10x`), Zoom In/Out/Reset (`+`, `−`, `⟲`), Publish/Share Snapshot (`↗`), Script/Tester, Journal, Export/Restore, Save All (`Ctrl+S`), Screener, Order Panel, DOM Ladder, Hotkeys Help, Alerts, Theme Studio, Chart Settings, and Fullscreen.
- **Theme Studio (15 Editable Presets):** TradingView Classic Dark, Cyberpunk Premium, Mono, Blue & Orange, Catppuccin Mocha/Macchiato/Frappe/Latte, Nord, Dracula, Gruvbox Dark, Solarized Dark, High Contrast OLED, Gold/Obsidian, and Matrix Phosphor — customize live, reset, duplicate/delete custom themes, and import/export JSON.

### Bar Replay & Paper Execution (#1 Priority)
- **Strict look-ahead firewall:** `VisibleDataWindow` guarantees indicators, drawings, magnet snapping, and paper orders only see `open_time_utc <= cursor_ts_utc`.
- **Playback & management:** Play/pause (`Space`), step forward/backward, scrubber, speed selector (`0.1x`–`10x`), clickable Pins/Bookmarks, and exact `Ctrl+S` checkpoint resume.
- **Replay paper trading:** Market/Limit/Stop orders, partial `TP1`/`TP2`/`TP3` exits, 1-click **Break-Even** (spread-adjusted), monotonic **Trailing Stop**, draggable Entry/SL/TP & Alert lines on canvas, and conservative **worst-case SL-first** intrabar conflict resolution.
- **Blind Replay Practice Mode:** Masks symbol, venue, watermark, crosshair timestamps, and time-axis ticks with a 1-click `Reveal` button.
- **Prop-Firm Challenge Simulator:** Live tracker for profit target, daily loss limit, static/trailing max drawdown, min trading days, and `ACTIVE` / `PASSED` / `FAILED` status.
- **Post-Trade Review Card & HTML Report:** Tracks exact MAE/MFE excursion distances, setup/emotion tags, notes, pre-trade checklist `%`, exit PNG snapshots, 1-click sync to Trading Journal, and standalone annotated HTML report export with inline SVG equity curve.

### Categorized Left Drawing Toolbar & Floating Favorites Bar
- **8 expandable TradingView-style categories** (all market-coordinate anchored to `(utc_ts, scaled_price)`):
  - **Cursors:** Cross, Dot, Arrow, Demonstration (laser ring), Magic (smart snap), Eraser (click-to-delete)
  - **Trend Lines & Channels:** Trend Line, Ray, Info Line, Extended Line, Horizontal Line/Ray, Vertical Line, Crossline, Parallel Channel, Regression Trend (OLS + ±2σ), Flat Top/Bottom, Disjoint Channel
  - **Fibonacci, Gann & Pitchforks:** Fib Retracement, Trend-Based Fib Extension, Fib Channel, Fib Time Zone, Speed Resistance Fan/Arcs, Gann Box/Square/Fan, Pitchfork & Schiff / Modified Schiff / Inside variants
  - **Patterns & Cycles:** XABCD, Cypher, Head & Shoulders, ABCD, Triangle, Three Drives, Elliott Waves (`1-5`, `A-B-C`), Cyclic Lines, Time Cycles, Sine Line
  - **Forecasting & Measurement:** Long/Short Position, Position Forecast, Bars Pattern (Ghost Copy), Ghost Feed, Sector, Measure, Price Range, Date Range
  - **Volume-Based Drawings:** Anchored VWAP (±1σ/±2σ), Fixed-Range Volume Profile, Anchored Volume Profile *(strictly from reported volume — shows `N/A` if missing)*
  - **Geometric Shapes:** Brush, Highlighter, Arrow/Marker, Rectangle, Rotated Rectangle, Path, Circle, Ellipse, Polyline, Curve, Double Curve, Arc
  - **Annotation Tools:** Text, Anchored Text, Note, Price Note, Pin, Table, Callout, Flag, Signpost, Image/Icon embed
- **Utilities:** Weak/Strong Magnet with **Snap to Indicators**, Stay-in-Drawing Mode, Lock All Drawings, Hide Drawings / Indicators / Orders, Sync Drawings across panes, Undo/Redo, Object Tree, and Volume toggle.
- **Floating Favorite (Star) Toolbar:** Pin/unpin tools with `☆`/`★`, drag the bar via the left grip (`⋮⋮`), drag icons left/right to reorder, toggle visibility from the bottom-left ★ button, and persist across reloads (`localStorage`). Same star pinning applies to **Indicators**, **Timeframes**, and **Chart Types**.
- **Floating Drawing Toolbar:** Color swatches & picker, Line Width, Line Style, **Fill Color** toggle/picker, **Extend Line (`Ext`)** toggle, Templates, Alert, Lock, Hide/Show, Clone, Settings Gear, and Delete.

### Indicators, Legend Controls & Pine-like Strategy Tester
- **15 built-in indicators:** `SMA`, `EMA`, `WMA`, `VWAP`, `RSI`, `MACD`, `Bollinger Bands`, `ATR`, `Stochastic`, `ADX`, `Supertrend`, `Ichimoku`, `Standard Pivots`, `Volume`, and `Donchian` (with dedicated bottom oscillator sub-panes).
- **Indicator Legend & Inline Action Controls:** Each active indicator shows title, inputs, live value, **Eye** (hide/show without resetting inputs), **Gear** (Inputs/Style/Visibility modal), **`{ }`** (open Pine/script editor), **Trash** (remove), and **`•••`** menu (**Visual Order** Bring to Front / Send to Back, **Clone / Duplicate** independent copy, **Add Alert on Indicator**, **Export Data CSV**), plus a collapse chevron (`^`).
- **Indicators side tab:** Pinned `★ Favorites` section, settings gear (`⚙`), and Remove (`✕`) button that cleans up `enabledIndicators` and `indicatorConfigs`.
- **Sandboxed Pine-like Editor & Optimizer:** Watchdog timeout, static **repaint auditor**, 70% In-Sample / 30% Out-of-Sample optimizer, UTC session/weekday filter, and deterministic **500-run Monte Carlo Stress Tester** (`P5`/`P50`/`P95`, DD, Risk of Ruin `%`).

### Direct Data Providers, Overlays & Trading Journal
- **Direct loading (no mandatory CSV import):** Auto-loads live candles on startup using `TWELVEDATA_API_KEY` (falling back to public **Binance Spot** crypto when unconfigured). Also supports **Dukascopy** (FX/Metals, no key), **CryptoHFTData** (tick Parquet order flow / CVD, L2 book, Funding Rate, Open Interest, Liquidations), and **Binance Spot WebSocket** live streaming (`LIVE` / `RECONNECTING` / `STALE` status pill).
- **Dual-Symbol Comparison & Correlation:** Timestamp-aligned normalized `%` comparison overlay + rolling Pearson correlation (`-1..+1`) sub-pane.
- **MTF Trend Matrix Widget:** `5m`/`15m`/`1h`/`4h`/`1d` × `EMA 9/21`, `RSI(14)`, `Supertrend`, and `Structure` from closed bars.
- **Overlays (toggleable in Chart Settings → Overlays & Features):** Trading Sessions (Asian/London/NY), Killzones, PDH/PDL, PWH/PWL, ORB, Visible-Range Volume Profile, non-repainting SMC (`BOS`/`CHoCH`/`FVG`/OB), Economic News CSV markers, and Risk-Based Position Sizer.
- **Dark-Mode Trading Journal & Analytics Dashboard:** 6 tabs (`Overview`, `Positions`, `Activity`, `Setups`, `Analytics`, `Accounts`), Daily/Monthly P&L Calendar with drill-down drawer, equity + underwater drawdown charts, expectancy matrices, Executed vs. Benchmark slippage drift, Prop-Firm guardrails, multi-file CSV batch import, Replay trade sync, and HTML/PDF export.
- **PWA & Responsive:** Installable PWA (`public/manifest.json`, `public/sw.js` — never caches `/api/`), desktop/tablet/mobile layouts, floating Mobile Quick-Draw bar (`<= 1024px`), and bottom essential strip (`< 768px`) with safe-area padding.

---

## Prerequisites

- **Node.js** `20+` (recommended: `22 LTS`)
- **pnpm** `9+` (`corepack enable` or `npm install -g pnpm`)
- **Optional — Rust toolchain** (`cargo`) for compiling/testing `crates/core_backend` and packaging a native desktop app with **Tauri v2** (on Linux requires `libwebkit2gtk-4.1-dev`)
- **Optional — Python 3** (stdlib only, zero extra packages) for running `scripts/fetch_dukascopy.py`

---

## How to Run This Project

### 1. Clone or unzip
```bash
git clone https://github.com/aniketsorathiya/ReplayLog---Trading-backrest-Journal.git
cd ReplayLog---Trading-backrest-Journal
```
*(Or unzip `meridian-chart.zip` and `cd` into the extracted folder.)*

### 2. Install dependencies
```bash
pnpm install
```

### 3. Configure API keys *(optional)*
Copy the example environment file and add any personal keys you want to use:
```bash
cp .env.example .env.local
```

| Variable | Required? | Purpose |
|---|---|---|
| `TWELVEDATA_API_KEY` | Optional | Enables direct Forex/Metals/Stocks live candles (e.g., `XAU/USD`, `EUR/USD`, `AAPL`). Without it, public Binance Spot crypto loads automatically. |
| `CRYPTOHFTDATA_API_KEY` | Optional | Removes the 60 req/min rate limit for hourly tick Parquet order flow, L2 book, Funding Rate, OI, and Liquidations. |
| `TELEGRAM_BOT_TOKEN` | Optional | Server-side Telegram alert webhook delivery (`POST /api/send-alert-webhook`). |
| `TELEGRAM_CHAT_ID` | Optional | Target Telegram chat ID for webhook alerts. |
| `DISCORD_WEBHOOK_URL` | Optional | Server-side Discord webhook alert delivery. |

> **Security:** Vite only exposes `VITE_*` and `TAURI_ENV_*` variables to the browser. All keys in `.env.local` stay strictly inside the local Node proxy (`scripts/providerProxy.ts`) and are never bundled into `dist/` or committed to Git.

### 4. Start the local dev server
```bash
pnpm dev
```
Open **`http://127.0.0.1:1420`** in your browser.

---

## Build, Test & Verify

```bash
# TypeScript strict typecheck
pnpm typecheck

# Frontend unit & module tests (Vitest — 13 files, 92 tests)
pnpm test

# Production build (outputs to dist/)
pnpm build

# Preview production build locally
pnpm preview

# Playwright headless Chromium E2E suite (11 specs)
pnpm test:e2e

# Full verification gate (typecheck + Vitest + Vite build + Rust core_backend)
bash scripts/verify_all.sh
```

### Native Desktop Build (Tauri v2 — optional)
```bash
cargo test -p core_backend
cargo tauri build
```
*(Requires WebView2 on Windows, Xcode Command Line Tools on macOS, or `libwebkit2gtk-4.1-dev` on Linux.)*

---

## Optional: Fetch Historical Dukascopy Data via CLI

`scripts/fetch_dukascopy.py` uses Python 3's standard library only (zero extra pip packages):
```bash
python3 scripts/fetch_dukascopy.py --symbol XAUUSD --start 2026-12-14 --end 2026-12-18 --basis BID --out .local_data/XAUUSD_BID_1m.csv
python3 scripts/fetch_dukascopy.py --symbol EURUSD --start 2026-12-14 --end 2026-12-18 --basis BID --out .local_data/EURUSD_BID_1m.csv
```
Then load the CSV in the app via the top-bar **CSV** button.

### Sample Trading Journal CSV Fixtures
Not auto-loaded into the UI — upload manually from **Journal → Import CSV(s)**:
- `tests/fixtures/sample_journal_trades.csv` — 24 sample multi-source trades (`XAUUSD`, `EURUSD`, `GBPUSD`, `USDJPY`, `BTCUSDT`) including a guardrail breach day.
- `tests/fixtures/sample_benchmark_trades.csv` — 7 matching benchmark rows for *Executed vs. Benchmark* slippage drift.

---

## Key Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl + S` / `Cmd + S` | Save all workspace state (chart, drawings, indicators, Replay checkpoint, journal) |
| `Ctrl + K` | Open Quick Search / Command Palette |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo drawing edits |
| `Alt + T` / `Alt + H` / `Alt + F` | Trend Line / Horizontal Line / Fib Retracement |
| `Alt + G` / `Alt + R` | Go to Date / Reset Zoom & Scale |
| `Alt + L` / `Alt + P` / `Alt + I` | Toggle Log / Percent / Inverted price scale |
| `Alt + A` / `Alt + S` | Add Alert / Download Snapshot PNG |
| `Shift + Down` / `Shift + Right` | Play/Pause Bar Replay / Step forward 1 bar |
| `Shift + F` | Toggle fullscreen chart mode |
| `Esc` | Cancel active drawing or close open menu/modal |

*(Press `?` or click the keyboard icon in the top bar for the full TradingView shortcut reference.)*

---

## Project Structure

```text
├── src/
│   ├── app/                      # App shell, styles.css, main.tsx
│   ├── components/               # Shared SVG icons (TvIcons.tsx)
│   ├── contracts/                # Zod schemas & shared market/drawing/alert types
│   └── modules/
│       ├── alert_system/         # Exact decimal crossing alerts & dedupe guards
│       ├── chart_engine/         # Canvas 2D renderer, ChartPane, IndicatorLegendBar, Theme Studio, Overlays
│       ├── data_layer/           # Dukascopy/Binance/TwelveData/CryptoHFTData adapters & live WS
│       ├── drawing_tools/        # Tool catalog, Favorites store, Categorized rail, Settings UI
│       ├── indicator_engine/     # 15 built-ins, Pine VM, Repaint auditor, Optimizer, Monte Carlo, MTF Matrix
│       ├── layout_manager/       # Loop-free SyncBus & multi-pane coordination
│       ├── performance_guard/    # FPS/memory monitor & visual envelope
│       ├── replay_engine/        # No-look-ahead Replay engine, Prop Simulator, HTML Report export
│       ├── shortcuts/            # Hotkeys modal, Quick Search, Screener, Paper Order Panel, DOM Ladder
│       ├── trading_journal/      # Dark-mode Trading Journal & Analytics Dashboard
│       └── workspace_persistence/# Atomic Ctrl+S save controller (SQLite WAL / localStorage fallback)
├── crates/core_backend/          # Rust backend (SQLite WAL, Parquet/SHA-256, DST calendar, Dukascopy)
├── src-tauri/                    # Tauri v2 desktop wrapper config
├── scripts/                      # providerProxy.ts, fetch_dukascopy.py, verify_all.sh
├── public/                       # PWA manifest.json & service worker (sw.js)
├── e2e/                          # Playwright E2E test specs
└── tests/fixtures/               # Sample Trading Journal & benchmark CSV fixtures
```

---

## Architecture & Data Integrity Notes
- **Never invents market data:** Missing bars render as hatched `DATA GAP` bands; missing volume renders as `N/A` in Volume Profile / Anchored VWAP; unconfigured webhooks return an explicit HTTP error rather than faking delivery.
- **Deterministic Replay:** Replay orders, indicators, and MTF trend matrices operate strictly over revealed bars with conservative **SL-first** conflict handling.
- **Persistence:** Uses SQLite `WAL` mode via Tauri IPC when packaged natively, and automatically falls back to browser `localStorage` + IndexedDB offline cache when running in Vite dev mode (clearly indicated by the `(Browser)` badge).

---

## License
Personal / local-first project — free for personal use and backtesting.
