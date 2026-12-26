use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use thiserror::Error;

use crate::persistence::backup_manager::BackupManager;
use crate::persistence::quarantine::count_quarantined;

const MIGRATION_0001: &str = include_str!("migrations/0001_init.sql");
const MIGRATION_0002: &str = include_str!("migrations/0002_replay_sessions.sql");

struct Migration {
    version: i64,
    name: &'static str,
    sql: &'static str,
}

const MIGRATIONS: &[Migration] = &[
    Migration {
        version: 1,
        name: "0001_init",
        sql: MIGRATION_0001,
    },
    Migration {
        version: 2,
        name: "0002_replay_sessions",
        sql: MIGRATION_0002,
    },
];

#[derive(Debug, Error)]
pub enum PersistenceError {
    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("Filesystem IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Database integrity check failed: {0}")]
    IntegrityFailed(String),
}

/// Mirrors src/contracts/platform.ts StorageHealthReport field-for-field.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct StorageHealthReport {
    pub db_path: String,
    pub schema_version: i64,
    pub wal_mode_enabled: bool,
    pub foreign_keys_enabled: bool,
    pub integrity_check_ok: bool,
    pub integrity_detail: String,
    pub quarantine_count: i64,
    pub backup_count: i64,
    pub last_backup_at_utc: Option<i64>,
}

pub struct WorkspaceDb {
    conn: Connection,
    db_path: PathBuf,
    backups: BackupManager,
}

impl WorkspaceDb {
    /// Opens (or initializes) the SQLite store with WAL mode, FK enforcement,
    /// startup `PRAGMA integrity_check`, pre-migration backup, and forward-only migrations.
    pub fn open(db_path: &Path, backup_dir: &Path, max_backups: usize) -> Result<Self, PersistenceError> {
        if let Some(parent) = db_path.parent() {
            fs::create_dir_all(parent)?;
        }
        let existed_with_bytes = db_path
            .metadata()
            .map(|m| m.len() > 0)
            .unwrap_or(false);

        let conn = Connection::open(db_path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "FULL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "busy_timeout", 5000)?;

        let integrity: String = conn.query_row("PRAGMA integrity_check", [], |row| row.get(0))?;
        if integrity != "ok" {
            return Err(PersistenceError::IntegrityFailed(integrity));
        }

        let backups = BackupManager::new(backup_dir.to_path_buf(), max_backups);
        let mut db = Self {
            conn,
            db_path: db_path.to_path_buf(),
            backups,
        };
        db.run_migrations(existed_with_bytes)?;
        Ok(db)
    }

    pub fn conn(&self) -> &Connection {
        &self.conn
    }

    pub(crate) fn conn_mut(&mut self) -> &mut Connection {
        &mut self.conn
    }

    pub fn backup_manager(&self) -> &BackupManager {
        &self.backups
    }

    fn run_migrations(&mut self, existed_with_bytes: bool) -> Result<(), PersistenceError> {
        self.conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS _schema_migrations (
                version INTEGER PRIMARY KEY,
                name TEXT NOT NULL,
                applied_at_utc INTEGER NOT NULL
            );",
        )?;

        let current_version: i64 = self.conn.query_row(
            "SELECT COALESCE(MAX(version), 0) FROM _schema_migrations",
            [],
            |row| row.get(0),
        )?;

        let pending: Vec<&Migration> = MIGRATIONS
            .iter()
            .filter(|m| m.version > current_version)
            .collect();

        if pending.is_empty() {
            return Ok(());
        }

        // Always take an automatic self-contained snapshot before migrating a populated existing DB.
        if existed_with_bytes && current_version > 0 {
            self.conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
            let reason = format!("pre_migration_from_v{current_version}");
            let _ = self.backups.create_backup(&self.db_path, &reason)?;
        }

        for migration in pending {
            let tx = self.conn.transaction()?;
            tx.execute_batch(migration.sql)?;
            let now_ms = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis() as i64)
                .unwrap_or(0);
            tx.execute(
                "INSERT INTO _schema_migrations (version, name, applied_at_utc) VALUES (?1, ?2, ?3)",
                rusqlite::params![migration.version, migration.name, now_ms],
            )?;
            tx.commit()?;
        }
        Ok(())
    }

    pub fn health_report(&self) -> Result<StorageHealthReport, PersistenceError> {
        let journal_mode: String = self
            .conn
            .query_row("PRAGMA journal_mode", [], |r| r.get(0))?;
        let fk_flag: i64 = self.conn.query_row("PRAGMA foreign_keys", [], |r| r.get(0))?;
        let integrity: String = self
            .conn
            .query_row("PRAGMA integrity_check", [], |r| r.get(0))?;
        let schema_version: i64 = self.conn.query_row(
            "SELECT COALESCE(MAX(version), 0) FROM _schema_migrations",
            [],
            |r| r.get(0),
        )?;
        let quarantine_count = count_quarantined(&self.conn)?;
        let backup_list = self.backups.list_backups()?;
        let last_backup_at_utc = self.backups.last_backup_at_utc()?;

        Ok(StorageHealthReport {
            db_path: self.db_path.display().to_string(),
            schema_version,
            wal_mode_enabled: journal_mode.eq_ignore_ascii_case("wal"),
            foreign_keys_enabled: fk_flag == 1,
            integrity_check_ok: integrity == "ok",
            integrity_detail: integrity,
            quarantine_count,
            backup_count: backup_list.len() as i64,
            last_backup_at_utc,
        })
    }

    pub fn create_manual_backup(&self, reason: &str) -> Result<PathBuf, PersistenceError> {
        // Checkpoint WAL into main DB file so the backup snapshot is complete & self-contained.
        self.conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")?;
        let path = self.backups.create_backup(&self.db_path, reason)?;
        Ok(path)
    }
}
