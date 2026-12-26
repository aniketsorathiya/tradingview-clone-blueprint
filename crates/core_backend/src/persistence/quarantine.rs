use rusqlite::{params, Connection};
use std::time::{SystemTime, UNIX_EPOCH};

/// Preserves corrupted/unreadable workspace records untouched instead of silently deleting them.
pub fn record_quarantine(
    conn: &Connection,
    id: &str,
    entity_type: &str,
    entity_id: Option<&str>,
    reason: &str,
    raw_payload: &str,
) -> rusqlite::Result<()> {
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    conn.execute(
        "INSERT OR REPLACE INTO quarantine_blobs
         (id, entity_type, entity_id, reason, raw_payload, quarantined_at_utc)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![id, entity_type, entity_id, reason, raw_payload, now_ms],
    )?;
    Ok(())
}

pub fn count_quarantined(conn: &Connection) -> rusqlite::Result<i64> {
    conn.query_row("SELECT COUNT(*) FROM quarantine_blobs", [], |r| r.get(0))
}
