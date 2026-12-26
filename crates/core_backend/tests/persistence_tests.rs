use core_backend::persistence::atomic_io::write_atomic;
use core_backend::persistence::quarantine::record_quarantine;
use core_backend::persistence::sqlite_db::WorkspaceDb;
use core_backend::persistence::workspace_save::{
    AlertRuleRecordInput, DrawingRecordInput, ReplayBookmarkInput, ReplaySessionCheckpointInput,
    ReplayTradeInput, SaveAllRequest, SaveTrigger, ScriptRecordInput, SettingEntryInput,
    WatchlistInput, WatchlistItemInput, WorkspaceRecordInput,
};
use rusqlite::Connection;
use tempfile::tempdir;

fn sample_save_request(save_id: &str, cursor_ts_utc: i64, speed: f64) -> SaveAllRequest {
    SaveAllRequest {
        save_id: save_id.to_string(),
        trigger: SaveTrigger::ManualCtrlS,
        workspace: WorkspaceRecordInput {
            id: "ws_main".to_string(),
            name: "Gold & BTC Backtest".to_string(),
            layout_json: r#"{"grid":"2x2"}"#.to_string(),
            schema_version: 1,
        },
        drawings: vec![DrawingRecordInput {
            id: "draw_1".to_string(),
            venue: "dukascopy".to_string(),
            symbol: "XAUUSD".to_string(),
            kind: "trendline".to_string(),
            folder_id: None,
            z_index: 1,
            locked: true,
            visible: true,
            sync_across_layout: false,
            payload_json: r#"{"anchors":[{"utc_ts":1700000040000,"scaled_price":2650100,"price_scale":3}]}"#.to_string(),
            schema_version: 1,
        }],
        watchlists: vec![WatchlistInput {
            id: "wl_1".to_string(),
            name: "Core Markets".to_string(),
            sort_order: 0,
            items: vec![
                WatchlistItemInput { id: "wi_1".to_string(), venue: "binance_spot".to_string(), symbol: "BTCUSDT".to_string(), sort_order: 0 },
                WatchlistItemInput { id: "wi_2".to_string(), venue: "dukascopy".to_string(), symbol: "XAUUSD".to_string(), sort_order: 1 },
            ],
        }],
        scripts: vec![ScriptRecordInput {
            id: "sc_1".to_string(),
            name: "London Breakout".to_string(),
            source_code: "//@version=5\nindicator('LB')".to_string(),
            last_audit_json: Some(r#"{"is_clean":true}"#.to_string()),
            schema_version: 1,
        }],
        alert_rules: vec![AlertRuleRecordInput {
            id: "al_1".to_string(),
            venue: "dukascopy".to_string(),
            symbol: "XAUUSD".to_string(),
            timeframe: "15m".to_string(),
            rule_json: r#"{"condition":"cross_up","threshold_scaled":2700000}"#.to_string(),
            enabled: true,
        }],
        replay_sessions: vec![ReplaySessionCheckpointInput {
            session_id: "rep_xau_1".to_string(),
            venue: "dukascopy".to_string(),
            symbol: "XAUUSD".to_string(),
            timeframe: "15m".to_string(),
            price_basis: "bid".to_string(),
            state: "paused".to_string(),
            cursor_ts_utc,
            range_start_utc: 1_700_000_000_000,
            range_end_utc: 1_700_500_000_000,
            speed_multiplier: speed,
            ambiguous_bar_count: 2,
            execution_cost_json: r#"{"spread_points":20,"slippage_points":5,"commission_bps":0.5,"explicit_gross_no_cost_mode":false,"intrabar_conflict_policy":"worst_case_sl_first"}"#.to_string(),
            replay_run_hash: "sha256:replayhash1".to_string(),
            error_message: None,
            bookmarks: vec![ReplayBookmarkInput {
                id: "bm_1".to_string(),
                label: "NY Open Rejection".to_string(),
                cursor_ts_utc,
                note: "Wait for 15m close".to_string(),
            }],
            trades: vec![ReplayTradeInput {
                id: "tr_1".to_string(),
                seq: 1,
                side: "long".to_string(),
                qty_scaled: 100,
                qty_scale: 2,
                price_scaled: 2_650_150,
                price_scale: 3,
                spread_points: 20,
                slippage_points: 5,
                fee_bps: 0.5,
                is_ambiguous_intrabar: false,
                executed_at_utc: cursor_ts_utc,
                note: "Entry A+".to_string(),
            }],
        }],
        settings: vec![SettingEntryInput {
            key: "theme".to_string(),
            value_json: r#""dark""#.to_string(),
        }],
    }
}

#[test]
fn sqlite_initializes_wal_foreign_keys_v2_migrations_and_passes_integrity_check() {
    let dir = tempdir().expect("tempdir");
    let db_path = dir.path().join("workspace.db");
    let backup_dir = dir.path().join("backups");

    let db = WorkspaceDb::open(&db_path, &backup_dir, 5).expect("open db");
    let health = db.health_report().expect("health report");

    assert_eq!(health.schema_version, 2);
    assert!(health.wal_mode_enabled);
    assert!(health.foreign_keys_enabled);
    assert!(health.integrity_check_ok);
    assert_eq!(health.integrity_detail, "ok");
    assert_eq!(health.quarantine_count, 0);
}

#[test]
fn foreign_key_enforcement_and_manual_backup_rotation_work() {
    let dir = tempdir().expect("tempdir");
    let db_path = dir.path().join("workspace.db");
    let backup_dir = dir.path().join("backups");

    let db = WorkspaceDb::open(&db_path, &backup_dir, 2).expect("open db");

    // Must reject drawing pointing to nonexistent workspace (FK ON).
    let fk_err = db.conn().execute(
        "INSERT INTO drawings
         (id, workspace_id, venue, symbol, kind, payload_json, updated_at_utc)
         VALUES ('d1', 'missing_ws', 'dukascopy', 'XAUUSD', 'trendline', '{}', 100)",
        [],
    );
    assert!(fk_err.is_err(), "foreign key constraint must reject orphan drawing");

    record_quarantine(
        db.conn(),
        "q1",
        "drawing",
        Some("bad_d1"),
        "Schema validation failed",
        "{broken_json",
    )
    .expect("quarantine insert");

    for i in 1..=3 {
        let _ = db
            .create_manual_backup(&format!("manual_{i}"))
            .expect("manual backup");
        std::thread::sleep(std::time::Duration::from_millis(5));
    }

    let health = db.health_report().expect("health report");
    assert_eq!(health.quarantine_count, 1);
    assert_eq!(health.backup_count, 2);
    assert!(health.last_backup_at_utc.is_some());
}

#[test]
fn atomic_write_replaces_target_cleanly_without_leftover_tmp_files() {
    let dir = tempdir().expect("tempdir");
    let target = dir.path().join("export.json");

    write_atomic(&target, br#"{"v":1}"#).expect("first write");
    write_atomic(&target, br#"{"v":2}"#).expect("second write");

    let content = std::fs::read_to_string(&target).expect("read target");
    assert_eq!(content, r#"{"v":2}"#);

    let entries: Vec<_> = std::fs::read_dir(dir.path())
        .expect("read dir")
        .filter_map(|e| e.ok())
        .collect();
    assert_eq!(entries.len(), 1, "no leftover .tmp files allowed");
}

#[test]
fn ctrl_s_save_all_persists_workspace_and_full_replay_session_atomically() {
    let dir = tempdir().expect("tempdir");
    let db_path = dir.path().join("workspace.db");
    let backup_dir = dir.path().join("backups");

    let mut db = WorkspaceDb::open(&db_path, &backup_dir, 5).expect("open db");
    let req = sample_save_request("save_001", 1_700_100_000_000, 2.0);
    let receipt = db.save_all_state(&req).expect("save_all_state");

    assert_eq!(receipt.drawings_saved, 1);
    assert_eq!(receipt.watchlists_saved, 1);
    assert_eq!(receipt.scripts_saved, 1);
    assert_eq!(receipt.alerts_saved, 1);
    assert_eq!(receipt.replay_sessions_saved, 1);
    assert_eq!(receipt.replay_bookmarks_saved, 1);
    assert_eq!(receipt.replay_trades_saved, 1);
    assert_eq!(receipt.settings_saved, 1);
    assert!(receipt.backup_path.is_some(), "Manual Ctrl+S must create backup snapshot");

    // Reopen fresh DB handle to verify real disk durability.
    drop(db);
    let reopened = WorkspaceDb::open(&db_path, &backup_dir, 5).expect("reopen db");
    let sessions = reopened
        .load_replay_sessions("ws_main")
        .expect("load replay sessions");
    assert_eq!(sessions.len(), 1);
    let s = &sessions[0];
    assert_eq!(s.session_id, "rep_xau_1");
    assert_eq!(s.cursor_ts_utc, 1_700_100_000_000);
    assert_eq!(s.speed_multiplier, 2.0);
    assert_eq!(s.ambiguous_bar_count, 2);
    assert_eq!(s.replay_run_hash, "sha256:replayhash1");
    assert_eq!(s.bookmarks.len(), 1);
    assert_eq!(s.bookmarks[0].label, "NY Open Rejection");
    assert_eq!(s.trades.len(), 1);
    assert_eq!(s.trades[0].price_scaled, 2_650_150);
}

#[test]
fn invalid_replay_cursor_rejects_save_without_corrupting_previous_checkpoint() {
    let dir = tempdir().expect("tempdir");
    let db_path = dir.path().join("workspace.db");
    let backup_dir = dir.path().join("backups");

    let mut db = WorkspaceDb::open(&db_path, &backup_dir, 5).expect("open db");
    let good = sample_save_request("save_good", 1_700_100_000_000, 1.0);
    db.save_all_state(&good).expect("save good");

    // Corrupt replay cursor strictly outside range -> must fail cleanly.
    let bad = sample_save_request("save_bad", 1_900_000_000_000, 1.0);
    assert!(db.save_all_state(&bad).is_err());

    let sessions = db.load_replay_sessions("ws_main").expect("load sessions");
    assert_eq!(sessions[0].cursor_ts_utc, 1_700_100_000_000);
}

#[test]
fn migrating_v1_db_to_v2_creates_automatic_pre_migration_backup() {
    let dir = tempdir().expect("tempdir");
    let db_path = dir.path().join("legacy_v1.db");
    let backup_dir = dir.path().join("backups");

    // Simulate an existing v1 database before migration 0002 existed.
    {
        let conn = Connection::open(&db_path).expect("open legacy");
        conn.execute_batch(include_str!(
            "../src/persistence/migrations/0001_init.sql"
        ))
        .expect("init v1");
        conn.execute_batch(
            "CREATE TABLE _schema_migrations (
                version INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                applied_at_utc INTEGER NOT NULL
            );
            INSERT INTO _schema_migrations (version, name, applied_at_utc) VALUES (1, '0001_init', 100);",
        )
        .expect("stamp v1");
    }

    let db = WorkspaceDb::open(&db_path, &backup_dir, 5).expect("upgrade v1 -> v2");
    let health = db.health_report().expect("health");
    assert_eq!(health.schema_version, 2);
    assert!(health.integrity_check_ok);
    assert_eq!(health.backup_count, 1, "must auto-backup before migrating v1 -> v2");

    let backups = db.backup_manager().list_backups().expect("list backups");
    let name = backups[0].file_name().unwrap().to_string_lossy();
    assert!(name.contains("pre_migration_from_v1"));
}
