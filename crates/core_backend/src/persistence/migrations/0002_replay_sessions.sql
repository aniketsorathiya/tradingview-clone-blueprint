-- Meridian Chart SQLite Schema — Migration 0002 (Replay Sessions & Atomic Ctrl+S Save History)
-- Makes Replay mode checkpoints, paper-trade fills, bookmarks, and Ctrl+S save receipts crash-safe.

CREATE TABLE IF NOT EXISTS replay_sessions (
    session_id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    venue TEXT NOT NULL,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    price_basis TEXT NOT NULL,
    state TEXT NOT NULL,
    cursor_ts_utc INTEGER NOT NULL,
    range_start_utc INTEGER NOT NULL,
    range_end_utc INTEGER NOT NULL,
    speed_multiplier REAL NOT NULL,
    ambiguous_bar_count INTEGER NOT NULL DEFAULT 0,
    execution_cost_json TEXT NOT NULL,
    replay_run_hash TEXT NOT NULL,
    error_message TEXT,
    updated_at_utc INTEGER NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_replay_sessions_workspace ON replay_sessions(workspace_id);

CREATE TABLE IF NOT EXISTS replay_bookmarks (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    label TEXT NOT NULL,
    cursor_ts_utc INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at_utc INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES replay_sessions(session_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_replay_bookmarks_session ON replay_bookmarks(session_id);

CREATE TABLE IF NOT EXISTS replay_trade_ledger (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    side TEXT NOT NULL,
    qty_scaled INTEGER NOT NULL,
    qty_scale INTEGER NOT NULL,
    price_scaled INTEGER NOT NULL,
    price_scale INTEGER NOT NULL,
    spread_points INTEGER NOT NULL,
    slippage_points INTEGER NOT NULL,
    fee_bps REAL NOT NULL,
    is_ambiguous_intrabar INTEGER NOT NULL DEFAULT 0,
    executed_at_utc INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (session_id) REFERENCES replay_sessions(session_id) ON DELETE CASCADE,
    UNIQUE (session_id, seq)
);

CREATE TABLE IF NOT EXISTS save_history (
    save_id TEXT PRIMARY KEY,
    trigger TEXT NOT NULL, -- 'manual_ctrl_s' | 'auto_save' | 'pre_close'
    workspace_id TEXT NOT NULL,
    saved_at_utc INTEGER NOT NULL,
    workspaces_saved INTEGER NOT NULL,
    drawings_saved INTEGER NOT NULL,
    watchlists_saved INTEGER NOT NULL,
    scripts_saved INTEGER NOT NULL,
    alerts_saved INTEGER NOT NULL,
    replay_sessions_saved INTEGER NOT NULL,
    replay_bookmarks_saved INTEGER NOT NULL,
    replay_trades_saved INTEGER NOT NULL,
    settings_saved INTEGER NOT NULL,
    backup_path TEXT,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
