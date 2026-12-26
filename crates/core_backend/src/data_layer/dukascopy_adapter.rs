use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::contracts::market_data::{CandleRecord, PriceBasis, QualityFlag, VolumeStatus};
use crate::data_layer::gap_detector::timeframe_to_ms;
use crate::data_layer::session_calendar::ymd_hm_to_utc_ms;

/// Official Dukascopy historical datafeed adapter (Forex & Spot Metals).
/// - Zero invented prices: empty/missing hours stay missing (detected later as GAP or CLOSED_SESSION).
/// - Preserves exact Dukascopy integer point scale (XAUUSD/XAGUSD/*JPY = 3, standard FX = 5).
/// - Separates BID and ASK cleanly — never silently mixes bases.

pub const DUKASCOPY_VENUE: &str = "dukascopy";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DukascopyInstrument {
    pub symbol: &'static str,
    pub price_scale: u8,
    pub point_divisor: i64,
    pub description: &'static str,
}

pub const DUKASCOPY_INSTRUMENTS: &[DukascopyInstrument] = &[
    DukascopyInstrument { symbol: "XAUUSD", price_scale: 3, point_divisor: 1_000, description: "Spot Gold / US Dollar" },
    DukascopyInstrument { symbol: "XAGUSD", price_scale: 3, point_divisor: 1_000, description: "Spot Silver / US Dollar" },
    DukascopyInstrument { symbol: "EURUSD", price_scale: 5, point_divisor: 100_000, description: "Euro / US Dollar" },
    DukascopyInstrument { symbol: "GBPUSD", price_scale: 5, point_divisor: 100_000, description: "British Pound / US Dollar" },
    DukascopyInstrument { symbol: "USDJPY", price_scale: 3, point_divisor: 1_000, description: "US Dollar / Japanese Yen" },
    DukascopyInstrument { symbol: "GBPJPY", price_scale: 3, point_divisor: 1_000, description: "British Pound / Japanese Yen" },
    DukascopyInstrument { symbol: "EURJPY", price_scale: 3, point_divisor: 1_000, description: "Euro / Japanese Yen" },
    DukascopyInstrument { symbol: "AUDUSD", price_scale: 5, point_divisor: 100_000, description: "Australian Dollar / US Dollar" },
    DukascopyInstrument { symbol: "USDCAD", price_scale: 5, point_divisor: 100_000, description: "US Dollar / Canadian Dollar" },
    DukascopyInstrument { symbol: "USDCHF", price_scale: 5, point_divisor: 100_000, description: "US Dollar / Swiss Franc" },
    DukascopyInstrument { symbol: "NZDUSD", price_scale: 5, point_divisor: 100_000, description: "New Zealand Dollar / US Dollar" },
];

pub fn normalize_dukascopy_symbol(raw: &str) -> String {
    raw.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_uppercase()
}

/// Returns Dukascopy's exact integer decimal scale (3 for metals & JPY pairs, 5 for standard FX).
pub fn dukascopy_scale_for_symbol(symbol: &str) -> u8 {
    let s = normalize_dukascopy_symbol(symbol);
    if let Some(meta) = DUKASCOPY_INSTRUMENTS.iter().find(|i| i.symbol == s) {
        return meta.price_scale;
    }
    if s.starts_with("XAU") || s.starts_with("XAG") || s.ends_with("JPY") {
        3
    } else {
        5
    }
}

/// Builds the official Dukascopy hourly tick URL (NOTE: Dukascopy month is 0-indexed: 00=Jan .. 11=Dec!).
pub fn build_dukascopy_tick_url(symbol: &str, year: i32, month_1based: u8, day: u8, hour_utc: u8) -> Result<String, String> {
    if !(1..=12).contains(&month_1based) || !(1..=31).contains(&day) || hour_utc > 23 {
        return Err(format!("Invalid UTC date/hour: {year}-{month_1based:02}-{day:02} {hour_utc:02}h"));
    }
    let sym = normalize_dukascopy_symbol(symbol);
    let mm0 = month_1based - 1;
    Ok(format!(
        "https://datafeed.dukascopy.com/datafeed/{sym}/{year:04}/{mm0:02}/{day:02}/{hour_utc:02}h_ticks.bi5"
    ))
}

/// Builds the official Dukascopy daily 1-minute candle URL (month is 0-indexed: 00=Jan .. 11=Dec!).
pub fn build_dukascopy_candle_url(symbol: &str, year: i32, month_1based: u8, day: u8, basis: PriceBasis) -> Result<String, String> {
    if !(1..=12).contains(&month_1based) || !(1..=31).contains(&day) {
        return Err(format!("Invalid UTC date: {year}-{month_1based:02}-{day:02}"));
    }
    let side = match basis {
        PriceBasis::Bid => "BID",
        PriceBasis::Ask => "ASK",
        other => return Err(format!("Dukascopy 1m .bi5 feeds only support BID or ASK basis, got '{}'", other.as_str())),
    };
    let sym = normalize_dukascopy_symbol(symbol);
    let mm0 = month_1based - 1;
    Ok(format!(
        "https://datafeed.dukascopy.com/datafeed/{sym}/{year:04}/{mm0:02}/{day:02}/{side}_candles_min_1.bi5"
    ))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DukascopyTick {
    pub timestamp_utc_ms: i64,
    pub ask_scaled: i64,
    pub bid_scaled: i64,
    pub ask_volume_micros: i64,
    pub bid_volume_micros: i64,
}

/// Decodes raw (already LZMA-decompressed) Dukascopy 20-byte big-endian tick records:
/// `[u32 ms_offset, u32 ask_raw, u32 bid_raw, f32 ask_vol, f32 bid_vol]`
pub fn decode_dukascopy_ticks_raw(raw: &[u8], hour_start_utc_ms: i64) -> Result<Vec<DukascopyTick>, String> {
    if raw.len() % 20 != 0 {
        return Err(format!("Invalid Dukascopy tick stream length {}: must be a multiple of 20 bytes", raw.len()));
    }
    let count = raw.len() / 20;
    let mut out = Vec::with_capacity(count);
    for chunk in raw.chunks_exact(20) {
        let ms_offset = i64::from(u32::from_be_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
        let ask_raw = i64::from(u32::from_be_bytes([chunk[4], chunk[5], chunk[6], chunk[7]]));
        let bid_raw = i64::from(u32::from_be_bytes([chunk[8], chunk[9], chunk[10], chunk[11]]));
        let ask_vol = f32::from_be_bytes([chunk[12], chunk[13], chunk[14], chunk[15]]);
        let bid_vol = f32::from_be_bytes([chunk[16], chunk[17], chunk[18], chunk[19]]);
        if ask_raw < bid_raw {
            return Err(format!(
                "Corrupt Dukascopy tick at offset {ms_offset}ms: crossed book ask ({ask_raw}) < bid ({bid_raw})"
            ));
        }
        out.push(DukascopyTick {
            timestamp_utc_ms: hour_start_utc_ms + ms_offset,
            ask_scaled: ask_raw,
            bid_scaled: bid_raw,
            ask_volume_micros: if ask_vol.is_finite() && ask_vol >= 0.0 {
                (f64::from(ask_vol) * 1_000_000.0).round() as i64
            } else {
                0
            },
            bid_volume_micros: if bid_vol.is_finite() && bid_vol >= 0.0 {
                (f64::from(bid_vol) * 1_000_000.0).round() as i64
            } else {
                0
            },
        });
    }
    Ok(out)
}

/// Decodes raw (already LZMA-decompressed) Dukascopy 24-byte big-endian 1m candle records.
/// CRITICAL DUKASCOPY ORDER: `[u32 sec_offset, u32 open, u32 close, u32 low, u32 high, f32 volume]` (O, C, L, H!)
pub fn decode_dukascopy_candles_raw(
    raw: &[u8],
    symbol: &str,
    day_start_utc_ms: i64,
    basis: PriceBasis,
    ingested_at_utc: i64,
) -> Result<Vec<CandleRecord>, String> {
    if raw.len() % 24 != 0 {
        return Err(format!("Invalid Dukascopy 1m candle stream length {}: must be a multiple of 24 bytes", raw.len()));
    }
    let sym = normalize_dukascopy_symbol(symbol);
    let scale = dukascopy_scale_for_symbol(&sym);
    let mut hasher = Sha256::new();
    hasher.update(raw);
    let batch_id = format!("dukascopy_bi5:{}", &hex::encode(hasher.finalize())[..16]);

    let mut out = Vec::with_capacity(raw.len() / 24);
    for chunk in raw.chunks_exact(24) {
        let sec_offset = i64::from(u32::from_be_bytes([chunk[0], chunk[1], chunk[2], chunk[3]]));
        let open = i64::from(u32::from_be_bytes([chunk[4], chunk[5], chunk[6], chunk[7]]));
        let close = i64::from(u32::from_be_bytes([chunk[8], chunk[9], chunk[10], chunk[11]]));
        let low = i64::from(u32::from_be_bytes([chunk[12], chunk[13], chunk[14], chunk[15]]));
        let high = i64::from(u32::from_be_bytes([chunk[16], chunk[17], chunk[18], chunk[19]]));
        let vol_f = f32::from_be_bytes([chunk[20], chunk[21], chunk[22], chunk[23]]);
        let open_ts = day_start_utc_ms + sec_offset * 1_000;

        let (volume, volume_status) = if vol_f.is_finite() && vol_f > 0.0 {
            (Some((f64::from(vol_f) * 1_000.0).round() as i64), VolumeStatus::Reported)
        } else if vol_f == 0.0 {
            (Some(0), VolumeStatus::ZeroReported)
        } else {
            (None, VolumeStatus::Missing)
        };

        let c = CandleRecord {
            venue: DUKASCOPY_VENUE.to_string(),
            symbol: sym.clone(),
            timeframe: "1m".to_string(),
            derived_from: None,
            open_time_utc: open_ts,
            close_time_utc: open_ts + 60_000,
            price_basis: basis,
            price_scale: scale,
            open,
            high,
            low,
            close,
            volume,
            volume_status,
            is_closed: true,
            quality_flag: QualityFlag::Verified,
            source_batch_id: batch_id.clone(),
            ingested_at_utc,
        };
        c.validate().map_err(|e| e.to_string())?;
        out.push(c);
    }
    Ok(out)
}

/// Aggregates real Dukascopy ticks into deterministic OHLC candles strictly on the requested basis (Bid or Ask).
pub fn aggregate_dukascopy_ticks_to_candles(
    ticks: &[DukascopyTick],
    symbol: &str,
    timeframe: &str,
    basis: PriceBasis,
    source_batch_id: &str,
    ingested_at_utc: i64,
) -> Result<Vec<CandleRecord>, String> {
    if ticks.is_empty() {
        return Ok(Vec::new());
    }
    let step_ms = timeframe_to_ms(timeframe)
        .ok_or_else(|| format!("Unsupported timeframe '{timeframe}'"))?;
    let sym = normalize_dukascopy_symbol(symbol);
    let scale = dukascopy_scale_for_symbol(&sym);

    let price_of = |t: &DukascopyTick| -> i64 {
        match basis {
            PriceBasis::Bid => t.bid_scaled,
            PriceBasis::Ask => t.ask_scaled,
            PriceBasis::Mid => (t.bid_scaled + t.ask_scaled) / 2,
            PriceBasis::Last => t.bid_scaled,
        }
    };
    let vol_of = |t: &DukascopyTick| -> i64 {
        match basis {
            PriceBasis::Ask => t.ask_volume_micros,
            _ => t.bid_volume_micros,
        }
    };

    let mut out: Vec<CandleRecord> = Vec::new();
    for t in ticks {
        let bucket = t.timestamp_utc_ms.div_euclid(step_ms) * step_ms;
        let p = price_of(t);
        let v = vol_of(t);

        if let Some(last) = out.last_mut() {
            if last.open_time_utc == bucket {
                if p > last.high { last.high = p; }
                if p < last.low { last.low = p; }
                last.close = p;
                last.volume = Some(last.volume.unwrap_or(0).saturating_add(v));
                last.volume_status = if last.volume.unwrap_or(0) > 0 {
                    VolumeStatus::Reported
                } else {
                    VolumeStatus::ZeroReported
                };
                continue;
            }
        }
        out.push(CandleRecord {
            venue: DUKASCOPY_VENUE.to_string(),
            symbol: sym.clone(),
            timeframe: timeframe.to_string(),
            derived_from: Some("tick".to_string()),
            open_time_utc: bucket,
            close_time_utc: bucket + step_ms,
            price_basis: basis,
            price_scale: scale,
            open: p,
            high: p,
            low: p,
            close: p,
            volume: Some(v),
            volume_status: if v > 0 { VolumeStatus::Reported } else { VolumeStatus::ZeroReported },
            is_closed: true,
            quality_flag: QualityFlag::Verified,
            source_batch_id: source_batch_id.to_string(),
            ingested_at_utc,
        });
    }
    Ok(out)
}

/// Parses Dukascopy's native `DD.MM.YYYY HH:MM:SS[.SSS][ GMT]` timestamp format into UTC ms.
pub fn parse_dukascopy_gmt_timestamp_ms(raw: &str) -> Result<i64, String> {
    let cleaned = raw.trim().trim_end_matches("GMT").trim();
    let mut parts = cleaned.split_whitespace();
    let date_s = parts.next().ok_or_else(|| format!("empty Dukascopy timestamp '{raw}'"))?;
    let time_s = parts.next().unwrap_or("00:00:00");

    let d_parts: Vec<&str> = date_s.split('.').collect();
    if d_parts.len() != 3 {
        return Err(format!("Expected DD.MM.YYYY format, got '{raw}'"));
    }
    let day: u8 = d_parts[0].parse().map_err(|_| format!("bad day in '{raw}'"))?;
    let month: u8 = d_parts[1].parse().map_err(|_| format!("bad month in '{raw}'"))?;
    let year: i32 = d_parts[2].parse().map_err(|_| format!("bad year in '{raw}'"))?;

    let t_parts: Vec<&str> = time_s.split(':').collect();
    let hh: u8 = t_parts.first().copied().unwrap_or("0").parse().map_err(|_| format!("bad hour in '{raw}'"))?;
    let mm: u8 = t_parts.get(1).copied().unwrap_or("0").parse().map_err(|_| format!("bad min in '{raw}'"))?;
    let sec_full = t_parts.get(2).copied().unwrap_or("0");
    let mut sec_split = sec_full.split('.');
    let ss: u8 = sec_split.next().unwrap_or("0").parse().map_err(|_| format!("bad sec in '{raw}'"))?;
    let ms_str = sec_split.next().unwrap_or("0");
    let ms: i64 = format!("{ms_str:0<3}")[..3]
        .parse()
        .map_err(|_| format!("bad ms in '{raw}'"))?;

    if !(1..=12).contains(&month) || !(1..=31).contains(&day) || hh > 23 || mm > 59 || ss > 59 {
        return Err(format!("out-of-range Dukascopy timestamp '{raw}'"));
    }
    Ok(ymd_hm_to_utc_ms(year, month, day, hh, mm) + i64::from(ss) * 1_000 + ms)
}
