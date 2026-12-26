use rusqlite::params;
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::persistence::sqlite_db::{PersistenceError, WorkspaceDb};

/// Mirrors src/contracts/save.ts field-for-field.
/// Everything saved by Ctrl+S commits inside a SINGLE atomic SQLite transaction.

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SaveTrigger {
    ManualCtrlS,
    AutoSave,
    PreClose,
}

impl SaveTrigger {
    pub fn as_str(&self) -> &'static str {
        match self {
            SaveTrigger::ManualCtrlS => "manual_ctrl_s",
            SaveTrigger::AutoSave => "auto_save",
            SaveTrigger::PreClose => "pre_close",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceRecordInput {
    pub id: String,
    pub name: String,
    pub layout_json: String,
    pub schema_version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DrawingRecordInput {
    pub id: String,
    pub venue: String,
    pub symbol: String,
    pub kind: String,
    pub folder_id: Option<String>,
    pub z_index: i64,
    pub locked: bool,
    pub visible: bool,
    pub sync_across_layout: bool,
    pub payload_json: String,
    pub schema_version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WatchlistItemInput {
    pub id: String,
    pub venue: String,
    pub symbol: String,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WatchlistInput {
    pub id: String,
    pub name: String,
    pub sort_order: i64,
    pub items: Vec<WatchlistItemInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScriptRecordInput {
    pub id: String,
    pub name: String,
    pub source_code: String,
    pub last_audit_json: Option<String>,
    pub schema_version: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlertRuleRecordInput {
    pub id: String,
    pub venue: String,
    pub symbol: String,
    pub timeframe: String,
    pub rule_json: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplayBookmarkInput {
    pub id: String,
    pub label: String,
    pub cursor_ts_utc: i64,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplayTradeInput {
    pub id: String,
    pub seq: i64,
    pub side: String,
    pub qty_scaled: i64,
    pub qty_scale: i64,
    pub price_scaled: i64,
    pub price_scale: i64,
    pub spread_points: i64,
    pub slippage_points: i64,
    pub fee_bps: f64,
    pub is_ambiguous_intrabar: bool,
    pub executed_at_utc: i64,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplaySessionCheckpointInput {
    pub session_id: String,
    pub venue: String,
    pub symbol: String,
    pub timeframe: String,
    pub price_basis: String,
    pub state: String,
    pub cursor_ts_utc: i64,
    pub range_start_utc: i64,
    pub range_end_utc: i64,
    pub speed_multiplier: f64,
    pub ambiguous_bar_count: i64,
    pub execution_cost_json: String,
    pub replay_run_hash: String,
    pub error_message: Option<String>,
    pub bookmarks: Vec<ReplayBookmarkInput>,
    pub trades: Vec<ReplayTradeInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SettingEntryInput {
    pub key: String,
    pub value_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveAllRequest {
    pub save_id: String,
    pub trigger: SaveTrigger,
    pub workspace: WorkspaceRecordInput,
    pub drawings: Vec<DrawingRecordInput>,
    pub watchlists: Vec<WatchlistInput>,
    pub scripts: Vec<ScriptRecordInput>,
    pub alert_rules: Vec<AlertRuleRecordInput>,
    pub replay_sessions: Vec<ReplaySessionCheckpointInput>,
    pub settings: Vec<SettingEntryInput>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SaveAllReceipt {
    pub save_id: String,
    pub trigger: SaveTrigger,
    pub workspace_id: String,
    pub saved_at_utc: i64,
    pub workspaces_saved: i64,
    pub drawings_saved: i64,
    pub watchlists_saved: i64,
    pub scripts_saved: i64,
    pub alerts_saved: i64,
    pub replay_sessions_saved: i64,
    pub replay_bookmarks_saved: i64,
    pub replay_trades_saved: i64,
    pub settings_saved: i64,
    pub backup_path: Option<String>,
}

impl WorkspaceDb {
    /// Saves ALL workspace + Replay mode state atomically inside one SQLite transaction.
    /// If ANY constraint fails, the ENTIRE save rolls back — never leaves half-saved Replay state.
    pub fn save_all_state(&mut self, req: &SaveAllRequest) -> Result<SaveAllReceipt, PersistenceError> {
        // Basic safety validation before touching disk.
        if req.save_id.trim().is_empty() || req.workspace.id.trim().is_empty() {
            return Err(PersistenceError::IntegrityFailed(
                "save_id and workspace.id must be non-empty".to_string(),
            ));
        }
        for s in &req.replay_sessions {
            if s.cursor_ts_utc < s.range_start_utc || s.cursor_ts_utc > s.range_end_utc {
                return Err(PersistenceError::IntegrityFailed(format!(
                    "Replay session '{}' cursor_ts_utc ({}) outside range [{}, {}]",
                    s.session_id, s.cursor_ts_utc, s.range_start_utc, s.range_end_utc
                )));
            }
            if !s.speed_multiplier.is_finite() || s.speed_multiplier <= 0.0 {
                return Err(PersistenceError::IntegrityFailed(format!(
                    "Replay session '{}' speed_multiplier must be positive and finite",
                    s.session_id
                )));
            }
        }

        let now_ms = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0);

        let mut drawings_saved: i64 = 0;
        let mut watchlists_saved: i64 = 0;
        let mut scripts_saved: i64 = 0;
        let mut alerts_saved: i64 = 0;
        let mut replay_sessions_saved: i64 = 0;
        let mut replay_bookmarks_saved: i64 = 0;
        let mut replay_trades_saved: i64 = 0;
        let mut settings_saved: i64 = 0;

        {
            let tx = self.conn_mut().transaction()?;

            // 1. Workspace layout
            tx.execute(
                "INSERT INTO workspaces (id, name, layout_json, schema_version, created_at_utc, updated_at_utc)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5)
                 ON CONFLICT(id) DO UPDATE SET
                   name = excluded.name,
                   layout_json = excluded.layout_json,
                   schema_version = excluded.schema_version,
                   updated_at_utc = excluded.updated_at_utc",
                params![
                    req.workspace.id,
                    req.workspace.name,
                    req.workspace.layout_json,
                    req.workspace.schema_version,
                    now_ms
                ],
            )?;

            // 2. Replace workspace drawings atomically so deletions are persisted too.
            tx.execute(
                "DELETE FROM drawings WHERE workspace_id = ?1",
                params![req.workspace.id],
            )?;
            for d in &req.drawings {
                tx.execute(
                    "INSERT INTO drawings
                     (id, workspace_id, venue, symbol, kind, folder_id, z_index, locked, visible,
                      sync_across_layout, payload_json, schema_version, updated_at_utc)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                    params![
                        d.id,
                        req.workspace.id,
                        d.venue,
                        d.symbol,
                        d.kind,
                        d.folder_id,
                        d.z_index,
                        i64::from(d.locked),
                        i64::from(d.visible),
                        i64::from(d.sync_across_layout),
                        d.payload_json,
                        d.schema_version,
                        now_ms
                    ],
                )?;
                drawings_saved += 1;
            }

            // 3. Watchlists & items
            for wl in &req.watchlists {
                tx.execute(
                    "INSERT INTO watchlists (id, name, sort_order, created_at_utc, updated_at_utc)
                     VALUES (?1, ?2, ?3, ?4, ?4)
                     ON CONFLICT(id) DO UPDATE SET
                       name = excluded.name,
                       sort_order = excluded.sort_order,
                       updated_at_utc = excluded.updated_at_utc",
                    params![wl.id, wl.name, wl.sort_order, now_ms],
                )?;
                tx.execute(
                    "DELETE FROM watchlist_items WHERE watchlist_id = ?1",
                    params![wl.id],
                )?;
                for item in &wl.items {
                    tx.execute(
                        "INSERT INTO watchlist_items (id, watchlist_id, venue, symbol, sort_order)
                         VALUES (?1, ?2, ?3, ?4, ?5)",
                        params![item.id, wl.id, item.venue, item.symbol, item.sort_order],
                    )?;
                }
                watchlists_saved += 1;
            }

            // 4. Custom scripts
            for sc in &req.scripts {
                tx.execute(
                    "INSERT INTO scripts
                     (id, name, source_code, last_audit_json, schema_version, created_at_utc, updated_at_utc)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
                     ON CONFLICT(id) DO UPDATE SET
                       name = excluded.name,
                       source_code = excluded.source_code,
                       last_audit_json = excluded.last_audit_json,
                       schema_version = excluded.schema_version,
                       updated_at_utc = excluded.updated_at_utc",
                    params![
                        sc.id,
                        sc.name,
                        sc.source_code,
                        sc.last_audit_json,
                        sc.schema_version,
                        now_ms
                    ],
                )?;
                scripts_saved += 1;
            }

            // 5. Alert rules
            for ar in &req.alert_rules {
                tx.execute(
                    "INSERT INTO alert_rules
                     (id, venue, symbol, timeframe, rule_json, enabled, created_at_utc, updated_at_utc)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
                     ON CONFLICT(id) DO UPDATE SET
                       venue = excluded.venue,
                       symbol = excluded.symbol,
                       timeframe = excluded.timeframe,
                       rule_json = excluded.rule_json,
                       enabled = excluded.enabled,
                       updated_at_utc = excluded.updated_at_utc",
                    params![
                        ar.id,
                        ar.venue,
                        ar.symbol,
                        ar.timeframe,
                        ar.rule_json,
                        i64::from(ar.enabled),
                        now_ms
                    ],
                )?;
                alerts_saved += 1;
            }

            // 6. FULL Replay sessions + bookmarks + trade ledger (#1 Priority)
            for rs in &req.replay_sessions {
                tx.execute(
                    "INSERT INTO replay_sessions
                     (session_id, workspace_id, venue, symbol, timeframe, price_basis, state,
                      cursor_ts_utc, range_start_utc, range_end_utc, speed_multiplier,
                      ambiguous_bar_count, execution_cost_json, replay_run_hash, error_message, updated_at_utc)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)
                     ON CONFLICT(session_id) DO UPDATE SET
                       workspace_id = excluded.workspace_id,
                       venue = excluded.venue,
                       symbol = excluded.symbol,
                       timeframe = excluded.timeframe,
                       price_basis = excluded.price_basis,
                       state = excluded.state,
                       cursor_ts_utc = excluded.cursor_ts_utc,
                       range_start_utc = excluded.range_start_utc,
                       range_end_utc = excluded.range_end_utc,
                       speed_multiplier = excluded.speed_multiplier,
                       ambiguous_bar_count = excluded.ambiguous_bar_count,
                       execution_cost_json = excluded.execution_cost_json,
                       replay_run_hash = excluded.replay_run_hash,
                       error_message = excluded.error_message,
                       updated_at_utc = excluded.updated_at_utc",
                    params![
                        rs.session_id,
                        req.workspace.id,
                        rs.venue,
                        rs.symbol,
                        rs.timeframe,
                        rs.price_basis,
                        rs.state,
                        rs.cursor_ts_utc,
                        rs.range_start_utc,
                        rs.range_end_utc,
                        rs.speed_multiplier,
                        rs.ambiguous_bar_count,
                        rs.execution_cost_json,
                        rs.replay_run_hash,
                        rs.error_message,
                        now_ms
                    ],
                )?;

                tx.execute(
                    "DELETE FROM replay_bookmarks WHERE session_id = ?1",
                    params![rs.session_id],
                )?;
                for bm in &rs.bookmarks {
                    tx.execute(
                        "INSERT INTO replay_bookmarks (id, session_id, label, cursor_ts_utc, note, created_at_utc)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                        params![bm.id, rs.session_id, bm.label, bm.cursor_ts_utc, bm.note, now_ms],
                    )?;
                    replay_bookmarks_saved += 1;
                }

                tx.execute(
                    "DELETE FROM replay_trade_ledger WHERE session_id = ?1",
                    params![rs.session_id],
                )?;
                for tr in &rs.trades {
                    tx.execute(
                        "INSERT INTO replay_trade_ledger
                         (id, session_id, seq, side, qty_scaled, qty_scale, price_scaled, price_scale,
                          spread_points, slippage_points, fee_bps, is_ambiguous_intrabar, executed_at_utc, note)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
                        params![
                            tr.id,
                            rs.session_id,
                            tr.seq,
                            tr.side,
                            tr.qty_scaled,
                            tr.qty_scale,
                            tr.price_scaled,
                            tr.price_scale,
                            tr.spread_points,
                            tr.slippage_points,
                            tr.fee_bps,
                            i64::from(tr.is_ambiguous_intrabar),
                            tr.executed_at_utc,
                            tr.note
                        ],
                    )?;
                    replay_trades_saved += 1;
                }
                replay_sessions_saved += 1;
            }

            // 7. User settings
            for entry in &req.settings {
                tx.execute(
                    "INSERT INTO user_settings (key, value_json, updated_at_utc)
                     VALUES (?1, ?2, ?3)
                     ON CONFLICT(key) DO UPDATE SET
                       value_json = excluded.value_json,
                       updated_at_utc = excluded.updated_at_utc",
                    params![entry.key, entry.value_json, now_ms],
                )?;
                settings_saved += 1;
            }

            // 8. Save receipt row inside the same transaction
            tx.execute(
                "INSERT INTO save_history
                 (save_id, trigger, workspace_id, saved_at_utc, workspaces_saved, drawings_saved,
                  watchlists_saved, scripts_saved, alerts_saved, replay_sessions_saved,
                  replay_bookmarks_saved, replay_trades_saved, settings_saved, backup_path)
                 VALUES (?1, ?2, ?3, ?4, 1, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, NULL)",
                params![
                    req.save_id,
                    req.trigger.as_str(),
                    req.workspace.id,
                    now_ms,
                    drawings_saved,
                    watchlists_saved,
                    scripts_saved,
                    alerts_saved,
                    replay_sessions_saved,
                    replay_bookmarks_saved,
                    replay_trades_saved,
                    settings_saved
                ],
            )?;

            tx.commit()?;
        }

        // Manual Ctrl+S also creates an atomic WAL-checkpointed backup snapshot.
        let backup_path = if req.trigger == SaveTrigger::ManualCtrlS {
            let p = self.create_manual_backup("ctrl_s")?;
            let path_str = p.display().to_string();
            self.conn().execute(
                "UPDATE save_history SET backup_path = ?1 WHERE save_id = ?2",
                params![path_str, req.save_id],
            )?;
            Some(path_str)
        } else {
            None
        };

        Ok(SaveAllReceipt {
            save_id: req.save_id.clone(),
            trigger: req.trigger.clone(),
            workspace_id: req.workspace.id.clone(),
            saved_at_utc: now_ms,
            workspaces_saved: 1,
            drawings_saved,
            watchlists_saved,
            scripts_saved,
            alerts_saved,
            replay_sessions_saved,
            replay_bookmarks_saved,
            replay_trades_saved,
            settings_saved,
            backup_path,
        })
    }

    /// Loads saved Replay checkpoints (including bookmarks & trade ledger) for exact resume.
    pub fn load_replay_sessions(
        &self,
        workspace_id: &str,
    ) -> Result<Vec<ReplaySessionCheckpointInput>, PersistenceError> {
        let mut stmt = self.conn().prepare(
            "SELECT session_id, venue, symbol, timeframe, price_basis, state,
                    cursor_ts_utc, range_start_utc, range_end_utc, speed_multiplier,
                    ambiguous_bar_count, execution_cost_json, replay_run_hash, error_message
             FROM replay_sessions
             WHERE workspace_id = ?1
             ORDER BY updated_at_utc DESC",
        )?;

        let rows = stmt.query_map(params![workspace_id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, i64>(8)?,
                r.get::<_, f64>(9)?,
                r.get::<_, i64>(10)?,
                r.get::<_, String>(11)?,
                r.get::<_, String>(12)?,
                r.get::<_, Option<String>>(13)?,
            ))
        })?;

        let mut sessions = Vec::new();
        for row_res in rows {
            let (
                session_id,
                venue,
                symbol,
                timeframe,
                price_basis,
                state,
                cursor_ts_utc,
                range_start_utc,
                range_end_utc,
                speed_multiplier,
                ambiguous_bar_count,
                execution_cost_json,
                replay_run_hash,
                error_message,
            ) = row_res?;

            let mut bm_stmt = self.conn().prepare(
                "SELECT id, label, cursor_ts_utc, note
                 FROM replay_bookmarks WHERE session_id = ?1 ORDER BY cursor_ts_utc ASC",
            )?;
            let bookmarks = bm_stmt
                .query_map(params![session_id], |b| {
                    Ok(ReplayBookmarkInput {
                        id: b.get(0)?,
                        label: b.get(1)?,
                        cursor_ts_utc: b.get(2)?,
                        note: b.get(3)?,
                    })
                })?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let mut tr_stmt = self.conn().prepare(
                "SELECT id, seq, side, qty_scaled, qty_scale, price_scaled, price_scale,
                        spread_points, slippage_points, fee_bps, is_ambiguous_intrabar, executed_at_utc, note
                 FROM replay_trade_ledger WHERE session_id = ?1 ORDER BY seq ASC",
            )?;
            let trades = tr_stmt
                .query_map(params![session_id], |t| {
                    Ok(ReplayTradeInput {
                        id: t.get(0)?,
                        seq: t.get(1)?,
                        side: t.get(2)?,
                        qty_scaled: t.get(3)?,
                        qty_scale: t.get(4)?,
                        price_scaled: t.get(5)?,
                        price_scale: t.get(6)?,
                        spread_points: t.get(7)?,
                        slippage_points: t.get(8)?,
                        fee_bps: t.get(9)?,
                        is_ambiguous_intrabar: t.get::<_, i64>(10)? != 0,
                        executed_at_utc: t.get(11)?,
                        note: t.get(12)?,
                    })
                })?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            sessions.push(ReplaySessionCheckpointInput {
                session_id,
                venue,
                symbol,
                timeframe,
                price_basis,
                state,
                cursor_ts_utc,
                range_start_utc,
                range_end_utc,
                speed_multiplier,
                ambiguous_bar_count,
                execution_cost_json,
                replay_run_hash,
                error_message,
                bookmarks,
                trades,
            });
        }

        Ok(sessions)
    }
}
