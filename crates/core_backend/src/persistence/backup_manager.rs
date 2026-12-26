use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::persistence::atomic_io::write_atomic;

/// Manages rolling SQLite backups & pre-migration snapshots.
#[derive(Debug, Clone)]
pub struct BackupManager {
    backup_dir: PathBuf,
    max_backups: usize,
}

impl BackupManager {
    pub fn new(backup_dir: PathBuf, max_backups: usize) -> Self {
        Self {
            backup_dir,
            max_backups: max_backups.max(1),
        }
    }

    pub fn backup_dir(&self) -> &Path {
        &self.backup_dir
    }

    /// Creates an atomic backup copy of `db_path` tagged with `reason` (e.g., "pre_migration_v1").
    pub fn create_backup(&self, db_path: &Path, reason: &str) -> io::Result<PathBuf> {
        fs::create_dir_all(&self.backup_dir)?;
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let safe_reason: String = reason
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
            .collect();
        let target = self
            .backup_dir
            .join(format!("meridian_{ts}_{safe_reason}.db.backup"));

        let bytes = fs::read(db_path)?;
        write_atomic(&target, &bytes)?;
        self.prune_old_backups()?;
        Ok(target)
    }

    pub fn list_backups(&self) -> io::Result<Vec<PathBuf>> {
        if !self.backup_dir.exists() {
            return Ok(Vec::new());
        }
        let mut entries: Vec<PathBuf> = fs::read_dir(&self.backup_dir)?
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.extension().and_then(|s| s.to_str()) == Some("backup"))
            .collect();
        entries.sort();
        Ok(entries)
    }

    pub fn last_backup_at_utc(&self) -> io::Result<Option<i64>> {
        let backups = self.list_backups()?;
        let Some(latest) = backups.last() else {
            return Ok(None);
        };
        let modified = fs::metadata(latest)?.modified()?;
        let ms = modified
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0);
        Ok(Some(ms))
    }

    fn prune_old_backups(&self) -> io::Result<()> {
        let backups = self.list_backups()?;
        if backups.len() <= self.max_backups {
            return Ok(());
        }
        let to_remove = backups.len() - self.max_backups;
        for path in backups.into_iter().take(to_remove) {
            let _ = fs::remove_file(path);
        }
        Ok(())
    }
}
