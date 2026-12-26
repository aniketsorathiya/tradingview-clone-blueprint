use serde::{Deserialize, Serialize};

use crate::contracts::market_data::CandleRecord;
use crate::data_layer::session_calendar::CalendarSpec;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum GapKind {
    #[serde(rename = "EXPECTED_CLOSED_SESSION")]
    ExpectedClosedSession,
    #[serde(rename = "MISSING_DATA_GAP")]
    MissingDataGap,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GapSegment {
    pub kind: GapKind,
    pub venue: String,
    pub symbol: String,
    pub timeframe: String,
    pub start_utc: i64,
    pub end_utc: i64,
    pub missing_bar_count: i64,
    pub reason: String,
}

pub fn timeframe_to_ms(tf: &str) -> Option<i64> {
    match tf {
        "1s" => Some(1_000),
        "1m" => Some(60_000),
        "3m" => Some(180_000),
        "5m" => Some(300_000),
        "15m" => Some(900_000),
        "30m" => Some(1_800_000),
        "1h" => Some(3_600_000),
        "2h" => Some(7_200_000),
        "4h" => Some(14_400_000),
        "1d" => Some(86_400_000),
        "1w" => Some(604_800_000),
        _ => None,
    }
}

/// Scans monotonic candles and classifies EVERY missing interval honestly:
/// - Closed market hours (Gold/FX weekends & holidays) -> EXPECTED_CLOSED_SESSION
/// - Missing open-session candle -> MISSING_DATA_GAP (never silently filled!)
pub fn detect_gaps(candles: &[CandleRecord], calendar: &CalendarSpec) -> Vec<GapSegment> {
    if candles.len() < 2 {
        return Vec::new();
    }
    let Some(step_ms) = timeframe_to_ms(&candles[0].timeframe) else {
        return Vec::new();
    };

    let mut gaps = Vec::new();
    for pair in candles.windows(2) {
        let prev = &pair[0];
        let next = &pair[1];
        let expected_next = prev.open_time_utc + step_ms;
        if next.open_time_utc <= expected_next {
            continue;
        }

        // Walk each missing slot and split contiguous runs by open vs closed status.
        let mut t = expected_next;
        let mut run_start = t;
        let mut run_kind = if calendar.is_open_utc(t) {
            GapKind::MissingDataGap
        } else {
            GapKind::ExpectedClosedSession
        };
        let mut run_count: i64 = 0;

        while t < next.open_time_utc {
            let kind = if calendar.is_open_utc(t) {
                GapKind::MissingDataGap
            } else {
                GapKind::ExpectedClosedSession
            };
            if kind != run_kind && run_count > 0 {
                gaps.push(make_gap(prev, run_kind, run_start, t, run_count, &calendar.id));
                run_start = t;
                run_kind = kind;
                run_count = 0;
            }
            run_count += 1;
            t += step_ms;
        }
        if run_count > 0 {
            gaps.push(make_gap(
                prev,
                run_kind,
                run_start,
                next.open_time_utc,
                run_count,
                &calendar.id,
            ));
        }
    }
    gaps
}

fn make_gap(
    sample: &CandleRecord,
    kind: GapKind,
    start_utc: i64,
    end_utc: i64,
    missing_bar_count: i64,
    cal_id: &str,
) -> GapSegment {
    let reason = match kind {
        GapKind::ExpectedClosedSession => {
            format!("Scheduled closed session ({cal_id}): {missing_bar_count} bar(s)")
        }
        GapKind::MissingDataGap => {
            format!("Missing open-session market data ({cal_id}): {missing_bar_count} bar(s) absent")
        }
    };
    GapSegment {
        kind,
        venue: sample.venue.clone(),
        symbol: sample.symbol.clone(),
        timeframe: sample.timeframe.clone(),
        start_utc,
        end_utc,
        missing_bar_count,
        reason,
    }
}
