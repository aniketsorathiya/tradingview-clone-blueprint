use crate::contracts::market_data::{CandleRecord, QualityFlag, VolumeStatus};
use crate::data_layer::gap_detector::timeframe_to_ms;
use crate::data_layer::session_calendar::CalendarSpec;

/// Deterministically aggregates base candles (e.g., 1m) into higher timeframe (e.g., 15m, 1h, 4h, 1d).
/// Tags any incomplete bucket as `QualityFlag::PartialBar` — NEVER pretends a partial bar is complete!
pub fn aggregate_candles(
    base: &[CandleRecord],
    target_tf: &str,
    calendar: &CalendarSpec,
) -> Result<Vec<CandleRecord>, String> {
    if base.is_empty() {
        return Ok(Vec::new());
    }
    let base_tf = &base[0].timeframe;
    let base_ms = timeframe_to_ms(base_tf)
        .ok_or_else(|| format!("Unsupported base timeframe: {base_tf}"))?;
    let target_ms = timeframe_to_ms(target_tf)
        .ok_or_else(|| format!("Unsupported target timeframe: {target_tf}"))?;
    if target_ms < base_ms || target_ms % base_ms != 0 {
        return Err(format!(
            "Target timeframe {target_tf} must be an integer multiple of base {base_tf}"
        ));
    }
    if target_ms == base_ms {
        return Ok(base.to_vec());
    }

    let mut buckets: Vec<(i64, Vec<&CandleRecord>)> = Vec::new();
    for c in base {
        let bucket_open = if target_tf == "1d" {
            calendar.daily_bucket_start_utc(c.open_time_utc)
        } else {
            c.open_time_utc.div_euclid(target_ms) * target_ms
        };
        if let Some((last_open, list)) = buckets.last_mut() {
            if *last_open == bucket_open {
                list.push(c);
                continue;
            }
        }
        buckets.push((bucket_open, vec![c]));
    }

    let mut result = Vec::with_capacity(buckets.len());
    for (bucket_open, group) in buckets {
        let first = group[0];
        let last = group[group.len() - 1];
        let bucket_close = bucket_open + target_ms;

        // Count how many constituent base slots are expected to be OPEN inside this HTF bucket.
        let mut expected_open_bars: usize = 0;
        let mut t = bucket_open;
        while t < bucket_close {
            if calendar.is_open_utc(t) {
                expected_open_bars += 1;
            }
            t += base_ms;
        }

        let open = first.open;
        let close = last.close;
        let high = group.iter().map(|c| c.high).max().unwrap_or(open);
        let low = group.iter().map(|c| c.low).min().unwrap_or(open);

        // Preserve honest missing volume semantics!
        let mut any_missing_vol = false;
        let mut vol_sum: i64 = 0;
        let mut any_reported = false;
        for c in &group {
            match (c.volume_status, c.volume) {
                (VolumeStatus::Missing, _) | (_, None) => any_missing_vol = true,
                (VolumeStatus::Reported, Some(v)) => {
                    vol_sum = vol_sum.saturating_add(v);
                    any_reported = true;
                }
                (VolumeStatus::ZeroReported, Some(_)) => {}
            }
        }
        let (volume, volume_status) = if any_missing_vol {
            (None, VolumeStatus::Missing)
        } else if !any_reported && vol_sum == 0 {
            (Some(0), VolumeStatus::ZeroReported)
        } else {
            (Some(vol_sum), VolumeStatus::Reported)
        };

        let all_closed = group.iter().all(|c| c.is_closed);
        let complete_count = expected_open_bars > 0 && group.len() == expected_open_bars;
        let any_partial_source = group
            .iter()
            .any(|c| matches!(c.quality_flag, QualityFlag::PartialBar));

        let quality_flag = if !complete_count || any_partial_source || !all_closed {
            QualityFlag::PartialBar
        } else if group.iter().all(|c| c.quality_flag == QualityFlag::Verified) {
            QualityFlag::Verified
        } else {
            first.quality_flag
        };

        result.push(CandleRecord {
            venue: first.venue.clone(),
            symbol: first.symbol.clone(),
            timeframe: target_tf.to_string(),
            derived_from: Some(base_tf.clone()),
            open_time_utc: bucket_open,
            close_time_utc: bucket_close,
            price_basis: first.price_basis,
            price_scale: first.price_scale,
            open,
            high,
            low,
            close,
            volume,
            volume_status,
            is_closed: all_closed && complete_count,
            quality_flag,
            source_batch_id: first.source_batch_id.clone(),
            ingested_at_utc: last.ingested_at_utc,
        });
    }

    Ok(result)
}
