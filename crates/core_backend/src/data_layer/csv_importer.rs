use std::collections::HashSet;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::contracts::market_data::{CandleRecord, PriceBasis, QualityFlag, VolumeStatus};
use crate::data_layer::gap_detector::timeframe_to_ms;
use crate::data_layer::parquet_store::compute_dataset_hash;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RejectedRow {
    pub line_number: usize,
    pub reason: String,
    pub raw_line: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ImportAuditReport {
    pub source_batch_id: String,
    pub dataset_hash: String,
    pub venue: String,
    pub symbol: String,
    pub timeframe: String,
    pub price_basis: PriceBasis,
    pub accepted_rows: usize,
    pub rejected_rows: Vec<RejectedRow>,
    pub duplicate_count: usize,
    pub out_of_order_count: usize,
}

pub struct CsvImportOptions {
    pub venue: String,
    pub symbol: String,
    pub timeframe: String,
    pub price_basis: PriceBasis,
    pub price_scale: u8,
    pub volume_scale: u8,
    pub ingested_at_utc: i64,
}

/// Parses exact decimal string (e.g., "2650.125") into scaled i64 WITHOUT floating-point drift.
pub fn parse_decimal_to_scaled(raw: &str, scale: u8) -> Result<i64, String> {
    let s = raw.trim();
    if s.is_empty() {
        return Err("empty numeric value".to_string());
    }
    let (neg, body) = if let Some(rest) = s.strip_prefix('-') {
        (true, rest)
    } else if let Some(rest) = s.strip_prefix('+') {
        (false, rest)
    } else {
        (false, s)
    };

    let mut parts = body.split('.');
    let int_part = parts.next().unwrap_or("");
    let frac_part = parts.next();
    if parts.next().is_some() {
        return Err(format!("invalid decimal '{s}'"));
    }
    if int_part.is_empty() && frac_part.map(|f| f.is_empty()).unwrap_or(true) {
        return Err(format!("invalid decimal '{s}'"));
    }
    if !int_part.bytes().all(|b| b.is_ascii_digit()) {
        return Err(format!("non-digit in integer part of '{s}'"));
    }
    let frac = frac_part.unwrap_or("");
    if !frac.bytes().all(|b| b.is_ascii_digit()) {
        return Err(format!("non-digit in fractional part of '{s}'"));
    }

    let scale_usize = usize::from(scale);
    let mut digits = String::with_capacity(int_part.len() + scale_usize);
    digits.push_str(if int_part.is_empty() { "0" } else { int_part });
    if frac.len() <= scale_usize {
        digits.push_str(frac);
        for _ in 0..(scale_usize - frac.len()) {
            digits.push('0');
        }
    } else {
        // Refuse silent truncation of extra precision digits — risk manager rule!
        let extra = &frac[scale_usize..];
        if extra.bytes().any(|b| b != b'0') {
            return Err(format!(
                "precision overflow: '{s}' has more decimals than configured scale={scale}"
            ));
        }
        digits.push_str(&frac[..scale_usize]);
    }

    let val: i64 = digits
        .parse()
        .map_err(|_| format!("integer overflow parsing '{s}' at scale={scale}"))?;
    Ok(if neg { -val } else { val })
}

/// Parses CSV market data (supports standard OHLC[V] with header, Binance kline CSV, and epoch ms/s or ISO-8601).
/// Never invents missing rows or silently turns missing volume into 0.
pub fn parse_ohlcv_csv(
    csv_text: &str,
    opts: &CsvImportOptions,
) -> Result<(Vec<CandleRecord>, ImportAuditReport), String> {
    let tf_ms = timeframe_to_ms(&opts.timeframe)
        .ok_or_else(|| format!("Unsupported timeframe '{}'", opts.timeframe))?;
    if opts.venue.trim().is_empty() || opts.symbol.trim().is_empty() {
        return Err("venue and symbol are required".to_string());
    }

    let mut hasher = Sha256::new();
    hasher.update(csv_text.as_bytes());
    let source_batch_id = format!("batch_sha256:{}", &hex::encode(hasher.finalize())[..16]);

    let mut candles: Vec<CandleRecord> = Vec::new();
    let mut rejected_rows: Vec<RejectedRow> = Vec::new();
    let mut duplicate_count = 0usize;
    let mut out_of_order_count = 0usize;
    let mut prev_open: Option<i64> = None;
    let mut seen_ts: HashSet<i64> = HashSet::new();

    for (idx, line) in csv_text.lines().enumerate() {
        let line_no = idx + 1;
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        // Skip header row if first token is non-numeric label.
        let first_tok = trimmed.split(',').next().unwrap_or("").trim();
        if line_no == 1 && first_tok.chars().any(|c| c.is_ascii_alphabetic()) {
            continue;
        }

        let cols: Vec<&str> = trimmed.split(',').map(|s| s.trim()).collect();
        if cols.len() < 5 {
            rejected_rows.push(RejectedRow {
                line_number: line_no,
                reason: format!("Expected at least 5 columns (time,O,H,L,C[,V]), got {}", cols.len()),
                raw_line: trimmed.to_string(),
            });
            continue;
        }

        let open_time_utc = match parse_timestamp_utc_ms(cols[0]) {
            Ok(ts) => ts,
            Err(e) => {
                rejected_rows.push(RejectedRow {
                    line_number: line_no,
                    reason: format!("Invalid timestamp: {e}"),
                    raw_line: trimmed.to_string(),
                });
                continue;
            }
        };

        let open = parse_decimal_to_scaled(cols[1], opts.price_scale);
        let high = parse_decimal_to_scaled(cols[2], opts.price_scale);
        let low = parse_decimal_to_scaled(cols[3], opts.price_scale);
        let close = parse_decimal_to_scaled(cols[4], opts.price_scale);

        let (open, high, low, close) = match (open, high, low, close) {
            (Ok(o), Ok(h), Ok(l), Ok(c)) => (o, h, l, c),
            (o, h, l, c) => {
                let err_msg = [o.err(), h.err(), l.err(), c.err()]
                    .into_iter()
                    .flatten()
                    .collect::<Vec<_>>()
                    .join("; ");
                rejected_rows.push(RejectedRow {
                    line_number: line_no,
                    reason: format!("Invalid OHLC price: {err_msg}"),
                    raw_line: trimmed.to_string(),
                });
                continue;
            }
        };

        let (volume, volume_status) = match cols.get(5).copied() {
            None | Some("") | Some("NA") | Some("N/A") | Some("null") => (None, VolumeStatus::Missing),
            Some(v_raw) => match parse_decimal_to_scaled(v_raw, opts.volume_scale) {
                Ok(0) => (Some(0), VolumeStatus::ZeroReported),
                Ok(v) if v > 0 => (Some(v), VolumeStatus::Reported),
                Ok(_) => {
                    rejected_rows.push(RejectedRow {
                        line_number: line_no,
                        reason: "Negative volume rejected".to_string(),
                        raw_line: trimmed.to_string(),
                    });
                    continue;
                }
                Err(e) => {
                    rejected_rows.push(RejectedRow {
                        line_number: line_no,
                        reason: format!("Invalid volume: {e}"),
                        raw_line: trimmed.to_string(),
                    });
                    continue;
                }
            },
        };

        if seen_ts.contains(&open_time_utc) {
            duplicate_count += 1;
            rejected_rows.push(RejectedRow {
                line_number: line_no,
                reason: format!("Duplicate timestamp {open_time_utc} rejected"),
                raw_line: trimmed.to_string(),
            });
            continue;
        }
        let mut quality_flag = QualityFlag::UnverifiedImport;
        if let Some(prev) = prev_open {
            if open_time_utc < prev {
                out_of_order_count += 1;
                quality_flag = QualityFlag::OutOfOrderFlagged;
                rejected_rows.push(RejectedRow {
                    line_number: line_no,
                    reason: format!("Out-of-order timestamp {open_time_utc} < previous {prev}"),
                    raw_line: trimmed.to_string(),
                });
                let _ = quality_flag;
                continue;
            }
        }

        let record = CandleRecord {
            venue: opts.venue.clone(),
            symbol: opts.symbol.clone(),
            timeframe: opts.timeframe.clone(),
            derived_from: None,
            open_time_utc,
            close_time_utc: open_time_utc + tf_ms,
            price_basis: opts.price_basis,
            price_scale: opts.price_scale,
            open,
            high,
            low,
            close,
            volume,
            volume_status,
            is_closed: true,
            quality_flag,
            source_batch_id: source_batch_id.clone(),
            ingested_at_utc: opts.ingested_at_utc,
        };

        if let Err(e) = record.validate() {
            rejected_rows.push(RejectedRow {
                line_number: line_no,
                reason: e.to_string(),
                raw_line: trimmed.to_string(),
            });
            continue;
        }

        seen_ts.insert(open_time_utc);
        prev_open = Some(open_time_utc);
        candles.push(record);
    }

    let dataset_hash = compute_dataset_hash(&candles);
    let report = ImportAuditReport {
        source_batch_id,
        dataset_hash,
        venue: opts.venue.clone(),
        symbol: opts.symbol.clone(),
        timeframe: opts.timeframe.clone(),
        price_basis: opts.price_basis,
        accepted_rows: candles.len(),
        rejected_rows,
        duplicate_count,
        out_of_order_count,
    };
    Ok((candles, report))
}

fn parse_timestamp_utc_ms(raw: &str) -> Result<i64, String> {
    let s = raw.trim();
    if let Ok(num) = s.parse::<i64>() {
        if num < 0 {
            return Err("negative timestamp".to_string());
        }
        // Heuristic: < 1e11 is epoch seconds (before year 5138), convert to ms; >= 1e14 is microseconds.
        if num < 100_000_000_000 {
            return Ok(num * 1_000);
        }
        if num >= 100_000_000_000_000 {
            return Ok(num / 1_000);
        }
        return Ok(num);
    }
    // Support Dukascopy native format: DD.MM.YYYY HH:MM:SS[.SSS][ GMT]
    if s.contains('.') && !s.contains('-') {
        return crate::data_layer::dukascopy_adapter::parse_dukascopy_gmt_timestamp_ms(s);
    }
    // Support basic ISO-8601 UTC: YYYY-MM-DD[T ]HH:MM[:SS][Z]
    let clean = s.trim_end_matches('Z').replace(' ', "T");
    let mut dt = clean.split('T');
    let date_s = dt.next().ok_or_else(|| format!("unrecognized timestamp '{s}'"))?;
    let time_s = dt.next().unwrap_or("00:00:00");
    let d_parts: Vec<&str> = date_s.split('-').collect();
    if d_parts.len() != 3 {
        return Err(format!("unrecognized date '{s}'"));
    }
    let y: i32 = d_parts[0].parse().map_err(|_| format!("bad year in '{s}'"))?;
    let m: u8 = d_parts[1].parse().map_err(|_| format!("bad month in '{s}'"))?;
    let d: u8 = d_parts[2].parse().map_err(|_| format!("bad day in '{s}'"))?;
    let t_parts: Vec<&str> = time_s.split(':').collect();
    let hh: u8 = t_parts.first().copied().unwrap_or("0").parse().map_err(|_| format!("bad hour in '{s}'"))?;
    let mm: u8 = t_parts.get(1).copied().unwrap_or("0").parse().map_err(|_| format!("bad min in '{s}'"))?;
    let ss: u8 = t_parts
        .get(2)
        .copied()
        .unwrap_or("0")
        .split('.')
        .next()
        .unwrap_or("0")
        .parse()
        .map_err(|_| format!("bad sec in '{s}'"))?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) || hh > 23 || mm > 59 || ss > 59 {
        return Err(format!("out-of-range calendar field in '{s}'"));
    }
    Ok(crate::data_layer::session_calendar::ymd_hm_to_utc_ms(y, m, d, hh, mm) + i64::from(ss) * 1_000)
}
