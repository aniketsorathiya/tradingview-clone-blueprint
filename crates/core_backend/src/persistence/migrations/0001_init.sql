-- Meridian Chart SQLite Schema — Migration 0001 (Initial Foundation)
-- Strictly metadata & user state ONLY. Raw OHLC market candles live in Parquet files (DATA_LAYER).

CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    layout_json TEXT NOT NULL,
    schema_version INTEGER NOT NULL DEFAULT 1,
    created_at_utc INTEGER NOT NULL,
    updated_at_utc INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS watchlists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at_utc INTEGER NOT NULL,
    updated_at_utc INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS watchlist_items (
    id TEXT PRIMARY KEY,
    watchlist_id TEXT NOT NULL,
    venue TEXT NOT NULL,
    symbol TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (watchlist_id) REFERENCES watchlists(id) ON DELETE CASCADE,
    UNIQUE (watchlist_id, venue, symbol)
);

CREATE TABLE IF NOT EXISTS drawings (
    id TEXT PRIMARY KEY,
    workspace_id TEXT NOT NULL,
    venue TEXT NOT NULL,
    symbol TEXT NOT NULL,
    kind TEXT NOT NULL,
    folder_id TEXT,
    z_index INTEGER NOT NULL DEFAULT 0,
    locked INTEGER NOT NULL DEFAULT 0,
    visible INTEGER NOT NULL DEFAULT 1,
    sync_across_layout INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL,
    schema_version INTEGER NOT NULL DEFAULT 1,
    updated_at_utc INTEGER NOT NULL,
    FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_drawings_symbol ON drawings(workspace_id, venue, symbol);

CREATE TABLE IF NOT EXISTS scripts (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    source_code TEXT NOT NULL,
    last_audit_json TEXT,
    schema_version INTEGER NOT NULL DEFAULT 1,
    created_at_utc INTEGER NOT NULL,
    updated_at_utc INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alert_rules (
    id TEXT PRIMARY KEY,
    venue TEXT NOT NULL,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    rule_json TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at_utc INTEGER NOT NULL,
    updated_at_utc INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS alert_audit_log (
    id TEXT PRIMARY KEY,
    alert_rule_id TEXT NOT NULL,
    dedupe_key TEXT NOT NULL UNIQUE,
    guard_status TEXT NOT NULL,
    trigger_time_utc INTEGER NOT NULL,
    trigger_price_scaled INTEGER,
    price_scale INTEGER,
    source_batch_id TEXT,
    detail TEXT NOT NULL,
    FOREIGN KEY (alert_rule_id) REFERENCES alert_rules(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS data_manifests (
    source_batch_id TEXT PRIMARY KEY,
    venue TEXT NOT NULL,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    price_basis TEXT NOT NULL,
    parquet_path TEXT NOT NULL,
    row_count INTEGER NOT NULL,
    first_open_utc INTEGER NOT NULL,
    last_open_utc INTEGER NOT NULL,
    dataset_hash TEXT NOT NULL,
    imported_at_utc INTEGER NOT NULL,
    source_description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS late_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    venue TEXT NOT NULL,
    symbol TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    open_time_utc INTEGER NOT NULL,
    previous_batch_id TEXT NOT NULL,
    new_batch_id TEXT NOT NULL,
    diff_json TEXT NOT NULL,
    recorded_at_utc INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quarantine_blobs (
    id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    reason TEXT NOT NULL,
    raw_payload TEXT NOT NULL,
    quarantined_at_utc INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_settings (
    key TEXT PRIMARY KEY,
    value_json TEXT NOT NULL,
    updated_at_utc INTEGER NOT NULL
);
