# PRODUCT_RULES.md

> Single source of truth for this TradingView-class charting and analysis platform.
> Every module, engineer, and automated agent must read this file first before making any design or implementation decision.
> All rules are written in plain English. Do not assume or invent decisions that are not recorded here.

---

## Non-Negotiable Data Integrity Rules (Always Active)

1. **Zero invented market data:** Never invent, interpolate, smooth, or fabricate OHLC, volume, or order-book data.
2. **Verifiable provenance:** Every candle must carry a verifiable source identifier and timestamp.
3. **Visible gaps and staleness:** Missing or delayed data must be visibly labeled as `data gap` or `stale`—never silently filled.
4. **Strict replay honesty:** Replay and backtesting must only use historical data that actually existed at that timestamp; zero look-ahead bias is permitted.
5. **Reproducible calculations:** Every indicator value, strategy metric, and drawing measurement must be reproducible from the exact raw historical data.

---

## Product Interview Decisions

### 1. Target Users & Primary Use Case
- **User's exact answer:** "my primary use is personal use and mostly backtest my strategys"
- **What this means in plain English:**
  - **Primary user:** A single personal user (the product owner), not a public multi-tenant SaaS crowd initially.
  - **Primary job to be done:** Backtesting trading strategies reliably and accurately—meaning historical data accuracy, deterministic bar replay, zero look-ahead bias, reproducible indicator calculations, and clean chart markup/review take priority over social feeds, public idea publishing, or enterprise team management.
  - **Risk implication:** Because this is for personal strategy backtesting (and strategies tested here may eventually inform real-capital decisions), the #1 failure mode is **false confidence**—a backtest or replay looking better than reality due to look-ahead bias, missing candles silently filled, indicator repainting, or mismatched timestamps.
  - **Still to confirm as we go:** Which exact markets (e.g., equities, options, futures, forex, crypto) and whether desktop-first / multi-monitor is assumed (covered in Questions 2 and 5).

### 2. Must-Have Data Sources & Brokers
- **User's exact answer:** "crypto and forex market like bitcoin and gold etc"
- **What this means in plain English:**
  - **Primary markets:**
    - **Crypto** (e.g., Bitcoin and other major pairs) — trades 24/7/365, exchange-specific liquidity/prices, high tick density, and possible perp/spot differences.
    - **Forex & spot metals** (e.g., Gold / XAUUSD, major currency pairs) — trades in weekly sessions (roughly Sunday evening UTC to Friday evening UTC) with weekend closures, holiday closures, broker-dependent bid/ask spreads, and rollover/swap effects.
  - **Data-integrity implication:** The `DATA_LAYER` must treat **expected session closures** (forex/gold weekends and market holidays) differently from **true data gaps** (missing bars during open trading hours). Never merge two different brokers' or exchanges' candles without labeling the source, because Gold and BTC prices can differ noticeably across venues.
  - **Specific brokers / providers & live vs. historical status:** The user did not name a specific broker or mandate live order execution yet. Therefore, the architecture must support a **pluggable adapter model** starting with:
    - **Must-have first tier (recommended baseline, pending owner sign-off in blueprint):** Local historical file import (CSV/Parquet) + public/standard historical & real-time crypto feed (e.g., Binance or Bybit APIs) + one reputable forex/metals historical & live feed (e.g., Dukascopy/OANDA/Twelve Data).
    - **Deferred / later:** Broker order execution, additional crypto exchanges, equities/options/futures, and multi-broker spread arbitrage feeds.
  - **Risk implication:** In forex and gold, backtesting on mid-price or last-price alone without modeling bid/ask spread and session rollover can make losing scalping strategies look profitable. Spread/fee assumptions must be explicit and configurable—never silently assumed as zero.

### 3. Preferred Tech Stack Constraints
- **User's exact answer:** "local in my computer"
- **What this means in plain English:**
  - **Deployment model:** **Local-first**—runs directly on the owner's own computer (no mandatory cloud servers, no mandatory user accounts/login walls, and works offline once historical data is downloaded).
  - **Data privacy & control:** Historical datasets, strategies, drawings, alerts, and workspace layouts live in local files/databases on the owner's machine where they can be backed up, inspected, and moved easily.
  - **No language/framework restriction specified:** Since the owner does not write production code and did not constrain specific languages, the blueprint will recommend the best modern local-first stack (favoring reliability, strong ecosystem support, fast historical candle/replay queries, and easy maintainability by AI coding agents or hired engineers).
  - **Scripting preference:** Not locked yet; the blueprint will clearly design a safe, sandboxed scripting architecture (Pine-like compatibility vs. Python compatibility) as a deliberate review decision.
  - **Risk implication:** Running locally removes cloud outages and hosting cost risks, **but** makes **local backup, atomic file writes, and disk-space management** critical—a power outage or app crash mid-save must never corrupt workspaces or historical datasets.

### 4. TradingView Feature Parity vs. Intentional Improvements
- **User's exact answer:** "Close parity"
- **What this means in plain English:**
  - **UI & workflow:** Match TradingView's familiar layout, keyboard shortcuts/hotkeys, chart controls, drawing toolbar, object tree, multi-chart layouts, bar replay flow, and indicator/watchlist ergonomics so existing muscle memory works immediately.
  - **Scripting direction:** Prioritize **Pine-like / Pine-compatible scripting semantics** (syntax feel, `open`/`high`/`low`/`close`/`volume`, series indexing, bar-by-bar execution model) rather than inventing a completely foreign workflow.
  - **Non-negotiable safety override:** Close parity applies to **usability and workflow**, never to silent data flaws. Where our data-integrity rules require stricter honesty (for example: flagging missing bars as `data gap`, warning on indicator repainting/look-ahead, or requiring explicit spread/fee settings), we preserve the familiar TradingView look-and-feel while displaying clear, honest status indicators and safeguards.
  - **Risk implication:** Trying to clone *100%* of TradingView's massive surface area in one shot is a classic project killer. Tiered scoping (MVP → Strong v1 → Later) is mandatory so the core charting, drawings, indicators, and replay actually match TradingView quality before piling on rare extras.

### 5. Mobile / Tablet Support Priority & Excluded Platforms
- **User's exact answer:** "for now only for pc after pc version is done we look for mobile"
- **What this means in plain English:**
  - **Phase 1 & Strong v1 target:** **PC / desktop only.** Optimize exclusively for mouse, keyboard shortcuts, large screens, and multi-monitor workflows.
  - **Mobile / tablet:** Deferred strictly until the PC version is complete and verified. No engineering time should be spent on touch gestures, tiny viewports, or mobile app-store builds right now.
  - **Smart architectural preparation (low cost):** Keep core engines (`DATA_LAYER`, `CHART_ENGINE`, `INDICATOR_ENGINE`, `REPLAY_ENGINE`) cleanly separated from the desktop window shell so a mobile/tablet companion view can be considered later without rewriting business logic.
  - **Open detail:** The exact PC OS (Windows vs. macOS vs. Linux) was not specified; default to a Windows-friendly cross-platform desktop setup unless constrained later.

### 6. Monetization Model
- **User's exact answer:** "Strictly personal / free forever"
- **What this means in plain English:**
  - **Zero monetization complexity:** No paywalls, no subscription tiers, no billing/Stripe integration, no license servers, no feature locks (e.g., no artificial cap on number of charts, indicators, alerts, or replay history), and no user-account sign-up walls.
  - **Data licensing benefit:** Personal, non-redistribution use avoids commercial redistribution licensing fees for market data—as long as data is never re-hosted or shared publicly.
  - **Open-source simplicity:** No commercial relicensing friction for dependencies, though we should still choose well-maintained, permissive open-source libraries to avoid vendor lock-in.
  - **Only real limits:** Hardware limits (CPU, RAM, disk speed) enforced cleanly by `PERFORMANCE_GUARD`—never artificial paywall limits.

### 7. Hard Constraints (Timeline, Team Size, Budget, Exclusions)
- **User's exact answer:** "fully production ready and made by you"
- **What this means in plain English:**
  - **Builder:** Built directly by the AI coding agent (Antigravity), reviewed and approved by the owner in plain English at clear milestones. Every module, contract, file path, and test must be unambiguous—zero tribal knowledge required.
  - **Quality bar:** **Fully production-ready.** No toy prototypes, no mocked/hardcoded prices, no skipped automated tests, no "we'll fix data accuracy later." Quality and integrity beat speed.
  - **Timeline & budget:** No artificial deadline or dollar budget was specified. Default to **zero-cost, open-source tooling** and **free/user-supplied historical data adapters first** (paid institutional historical feeds like tick-level Gold data remain strictly optional upgrades the owner can plug in later).
  - **Implicit exclusions (locked from Answers 1 & 6):** No user accounts, no cloud login wall, no billing/subscriptions, no paywalls/artificial limits, no public social/ideas feed, no ads or tracking telemetry.
  - **Safety exclusions until explicitly requested:** No live broker order placement / auto-trading and no black-box AI "buy/sell signal" predictions.

---

## Owner Quick-Reference Summary

| Decision | Locked Rule |
|---|---|
| **Primary User & Job** | Personal use; primarily strategy backtesting & chart analysis |
| **Markets** | Crypto (24/7, e.g., BTC) + Forex & Metals (session-based, e.g., XAUUSD / Gold) |
| **Hosting / Location** | Local-first on the owner's PC (offline-capable once data is cached) |
| **UX Direction** | Close TradingView parity (layout, hotkeys, drawings, replay, Pine-like scripts), with stricter data-honesty badges |
| **Platforms** | PC / desktop only for now; mobile/tablet deferred until PC version is done |
| **Monetization** | Strictly personal / free forever (zero paywalls or artificial caps) |
| **Build & Quality Bar** | Fully production-ready, built by Antigravity, zero shortcuts on data integrity |
| **#1 Priority Module** | **Replay Mode** (deterministic playback, exact resume, zero look-ahead, fast UX) |
| **Global Save Shortcut** | **`Ctrl+S` (and `Cmd+S`)** saves ALL state atomically (layouts, drawings, watchlists, indicators, scripts, settings, **and full Replay session state + fills + bookmarks**) |
| **Forex & Metals Source** | **Dukascopy (`dukascopy`)** — primary venue for FX pairs (`EURUSD`, `GBPUSD`, `USDJPY`, etc.) & spot metals (`XAUUSD`, `XAGUSD`), strict `bid`/`ask` separation & NY 17:00 rollover calendar |
| **Data Loading Mode** | **Direct Provider / API-Key Fetch is PRIMARY** (Dukascopy FX/Gold & Binance Crypto need no key; Twelve Data uses owner's API key). **CSV import is optional.** |

---

## Approvals Log
- **2026-12-23:** Owner replied **"Approved"** to [SYSTEM_BLUEPRINT.md](file:///home/antigravity/SYSTEM_BLUEPRINT.md) (recommended stack: Tauri v2 + React/TypeScript + Custom Canvas 2D + Parquet/DuckDB + SQLite; cross-platform PC default with Windows primary; historical/CSV/Parquet + replay first, live feeds wired in Phase 5). Phase 0 authorized.
- **2026-12-23:** Owner added two top-priority rules:
  1. **`Ctrl+S` Save All:** Pressing `Ctrl+S` (or `Cmd+S`) from anywhere must atomically save *all* workspace data—including layouts, drawings, watchlists, indicators, custom scripts, alerts, settings, and **full Replay mode state** (`cursor_ts_utc`, speed, range, simulated fills/positions, `replay_run_hash`, and bookmarks)—with a clear visible `Unsaved` / `Saving…` / `Saved HH:MM:SS` / `Save FAILED` indicator. Never silently fake a successful save.
  2. **Replay Mode Is #1 Priority:** Every scheduling, UX, and testing decision prioritizes Replay accuracy, speed, determinism, exact `Ctrl+S` resume, and zero look-ahead bias above secondary live/extra features.
- **2026-12-23:** Owner selected **Dukascopy** as the Forex & Spot Metals data source (`"now use Dukascopy for forex"`). All FX/metals default to `venue: "dukascopy"`, explicit `bid`/`ask` basis, exact Dukascopy point scales (`3` for `XAUUSD`/`XAGUSD`/`*JPY`, `5` for standard FX), DST-aware NY 17:00 rollover calendar, and zero silent synthetic fallback if Dukascopy data is missing or unreachable.
- **2026-12-23:** Owner requested **direct provider / API-key fetching as the primary workflow** (`"import historical data is optional and fetch all candle sitck data directly thoru api key ot direct to data provider"`). CSV import remains available as an optional fallback. Never hardcode secrets or silently invent prices when a provider or API key fails.



