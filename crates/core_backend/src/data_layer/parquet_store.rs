use std::fs::{self, File};
use std::path::Path;
use std::sync::Arc;

use arrow_array::{
    Array, BooleanArray, Int64Array, RecordBatch, StringArray, UInt8Array,
};
use arrow_schema::{DataType, Field, Schema};
use parquet::arrow::arrow_reader::ParquetRecordBatchReaderBuilder;
use parquet::arrow::ArrowWriter;
use parquet::basic::Compression;
use parquet::file::properties::WriterProperties;
use sha2::{Digest, Sha256};
use thiserror::Error;

use crate::contracts::market_data::{
    CandleRecord, ContractError, PriceBasis, QualityFlag, VolumeStatus,
};

#[derive(Debug, Error)]
pub enum ParquetStoreError {
    #[error("Contract validation error: {0}")]
    Contract(#[from] ContractError),
    #[error("Mixed venue batch rejected: expected '{expected}', got '{actual}'")]
    MixedVenue { expected: String, actual: String },
    #[error("Mixed symbol batch rejected: expected '{expected}', got '{actual}'")]
    MixedSymbol { expected: String, actual: String },
    #[error("Mixed timeframe batch rejected: expected '{expected}', got '{actual}'")]
    MixedTimeframe { expected: String, actual: String },
    #[error("Mixed price_basis batch rejected: expected '{expected}', got '{actual}'")]
    MixedPriceBasis { expected: String, actual: String },
    #[error("Non-monotonic or duplicate timestamp: prev={prev_ts}, current={cur_ts}")]
    NonMonotonicTimestamp { prev_ts: i64, cur_ts: i64 },
    #[error("Cannot write an empty candle batch")]
    EmptyBatch,
    #[error("Filesystem IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Arrow error: {0}")]
    Arrow(#[from] arrow_schema::ArrowError),
    #[error("Parquet error: {0}")]
    Parquet(#[from] parquet::errors::ParquetError),
    #[error("Corrupt Parquet column '{0}'")]
    CorruptColumn(&'static str),
}

/// Canonical Apache Parquet schema for Meridian Chart candles.
pub fn candle_arrow_schema() -> Arc<Schema> {
    Arc::new(Schema::new(vec![
        Field::new("venue", DataType::Utf8, false),
        Field::new("symbol", DataType::Utf8, false),
        Field::new("timeframe", DataType::Utf8, false),
        Field::new("derived_from", DataType::Utf8, true),
        Field::new("open_time_utc", DataType::Int64, false),
        Field::new("close_time_utc", DataType::Int64, false),
        Field::new("price_basis", DataType::Utf8, false),
        Field::new("price_scale", DataType::UInt8, false),
        Field::new("open", DataType::Int64, false),
        Field::new("high", DataType::Int64, false),
        Field::new("low", DataType::Int64, false),
        Field::new("close", DataType::Int64, false),
        Field::new("volume", DataType::Int64, true),
        Field::new("volume_status", DataType::Utf8, false),
        Field::new("is_closed", DataType::Boolean, false),
        Field::new("quality_flag", DataType::Utf8, false),
        Field::new("source_batch_id", DataType::Utf8, false),
        Field::new("ingested_at_utc", DataType::Int64, false),
    ]))
}

/// Computes a deterministic SHA-256 dataset hash over validated canonical candle fields.
pub fn compute_dataset_hash(candles: &[CandleRecord]) -> String {
    let mut hasher = Sha256::new();
    for c in candles {
        hasher.update(c.venue.as_bytes());
        hasher.update([0]);
        hasher.update(c.symbol.as_bytes());
        hasher.update([0]);
        hasher.update(c.timeframe.as_bytes());
        hasher.update([0]);
        hasher.update(c.open_time_utc.to_le_bytes());
        hasher.update(c.close_time_utc.to_le_bytes());
        hasher.update(c.price_basis.as_str().as_bytes());
        hasher.update([c.price_scale]);
        hasher.update(c.open.to_le_bytes());
        hasher.update(c.high.to_le_bytes());
        hasher.update(c.low.to_le_bytes());
        hasher.update(c.close.to_le_bytes());
        match c.volume {
            Some(v) => {
                hasher.update([1]);
                hasher.update(v.to_le_bytes());
            }
            None => hasher.update([0]),
        }
        hasher.update(c.volume_status.as_str().as_bytes());
        hasher.update([u8::from(c.is_closed)]);
        hasher.update(c.quality_flag.as_str().as_bytes());
        hasher.update(c.source_batch_id.as_bytes());
    }
    format!("sha256:{}", hex::encode(hasher.finalize()))
}

/// Validates homogeneity, monotonicity, and OHLC invariants, then writes Snappy-compressed Parquet atomically.
pub fn write_candles_parquet(path: &Path, candles: &[CandleRecord]) -> Result<String, ParquetStoreError> {
    if candles.is_empty() {
        return Err(ParquetStoreError::EmptyBatch);
    }

    let first = &candles[0];
    let mut prev_open: Option<i64> = None;
    for c in candles {
        c.validate()?;
        if c.venue != first.venue {
            return Err(ParquetStoreError::MixedVenue {
                expected: first.venue.clone(),
                actual: c.venue.clone(),
            });
        }
        if c.symbol != first.symbol {
            return Err(ParquetStoreError::MixedSymbol {
                expected: first.symbol.clone(),
                actual: c.symbol.clone(),
            });
        }
        if c.timeframe != first.timeframe {
            return Err(ParquetStoreError::MixedTimeframe {
                expected: first.timeframe.clone(),
                actual: c.timeframe.clone(),
            });
        }
        if c.price_basis != first.price_basis {
            return Err(ParquetStoreError::MixedPriceBasis {
                expected: first.price_basis.as_str().to_string(),
                actual: c.price_basis.as_str().to_string(),
            });
        }
        if let Some(prev) = prev_open {
            if c.open_time_utc <= prev {
                return Err(ParquetStoreError::NonMonotonicTimestamp {
                    prev_ts: prev,
                    cur_ts: c.open_time_utc,
                });
            }
        }
        prev_open = Some(c.open_time_utc);
    }

    let schema = candle_arrow_schema();
    let batch = RecordBatch::try_new(
        schema.clone(),
        vec![
            Arc::new(StringArray::from(candles.iter().map(|c| c.venue.as_str()).collect::<Vec<_>>())),
            Arc::new(StringArray::from(candles.iter().map(|c| c.symbol.as_str()).collect::<Vec<_>>())),
            Arc::new(StringArray::from(candles.iter().map(|c| c.timeframe.as_str()).collect::<Vec<_>>())),
            Arc::new(StringArray::from(candles.iter().map(|c| c.derived_from.as_deref()).collect::<Vec<_>>())),
            Arc::new(Int64Array::from(candles.iter().map(|c| c.open_time_utc).collect::<Vec<_>>())),
            Arc::new(Int64Array::from(candles.iter().map(|c| c.close_time_utc).collect::<Vec<_>>())),
            Arc::new(StringArray::from(candles.iter().map(|c| c.price_basis.as_str()).collect::<Vec<_>>())),
            Arc::new(UInt8Array::from(candles.iter().map(|c| c.price_scale).collect::<Vec<_>>())),
            Arc::new(Int64Array::from(candles.iter().map(|c| c.open).collect::<Vec<_>>())),
            Arc::new(Int64Array::from(candles.iter().map(|c| c.high).collect::<Vec<_>>())),
            Arc::new(Int64Array::from(candles.iter().map(|c| c.low).collect::<Vec<_>>())),
            Arc::new(Int64Array::from(candles.iter().map(|c| c.close).collect::<Vec<_>>())),
            Arc::new(Int64Array::from(candles.iter().map(|c| c.volume).collect::<Vec<_>>())),
            Arc::new(StringArray::from(candles.iter().map(|c| c.volume_status.as_str()).collect::<Vec<_>>())),
            Arc::new(BooleanArray::from(candles.iter().map(|c| c.is_closed).collect::<Vec<_>>())),
            Arc::new(StringArray::from(candles.iter().map(|c| c.quality_flag.as_str()).collect::<Vec<_>>())),
            Arc::new(StringArray::from(candles.iter().map(|c| c.source_batch_id.as_str()).collect::<Vec<_>>())),
            Arc::new(Int64Array::from(candles.iter().map(|c| c.ingested_at_utc).collect::<Vec<_>>())),
        ],
    )?;

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    let tmp_path = path.with_extension("parquet.tmp");
    let file = File::create(&tmp_path)?;
    let props = WriterProperties::builder()
        .set_compression(Compression::SNAPPY)
        .build();
    let mut writer = ArrowWriter::try_new(file, schema, Some(props))?;
    writer.write(&batch)?;
    let file = writer.into_inner()?;
    file.sync_all()?;
    drop(file);
    fs::rename(&tmp_path, path)?;

    Ok(compute_dataset_hash(candles))
}

/// Reads candles back from Parquet and re-validates every row's OHLC and provenance contract.
pub fn read_candles_parquet(path: &Path) -> Result<Vec<CandleRecord>, ParquetStoreError> {
    let file = File::open(path)?;
    let builder = ParquetRecordBatchReaderBuilder::try_new(file)?;
    let reader = builder.build()?;
    let mut out = Vec::new();

    for batch_res in reader {
        let batch = batch_res?;
        let venues = as_str_col(&batch, 0, "venue")?;
        let symbols = as_str_col(&batch, 1, "symbol")?;
        let timeframes = as_str_col(&batch, 2, "timeframe")?;
        let derived = as_str_col(&batch, 3, "derived_from")?;
        let open_ts = as_i64_col(&batch, 4, "open_time_utc")?;
        let close_ts = as_i64_col(&batch, 5, "close_time_utc")?;
        let bases = as_str_col(&batch, 6, "price_basis")?;
        let scales = batch
            .column(7)
            .as_any()
            .downcast_ref::<UInt8Array>()
            .ok_or(ParquetStoreError::CorruptColumn("price_scale"))?;
        let opens = as_i64_col(&batch, 8, "open")?;
        let highs = as_i64_col(&batch, 9, "high")?;
        let lows = as_i64_col(&batch, 10, "low")?;
        let closes = as_i64_col(&batch, 11, "close")?;
        let volumes = as_i64_col(&batch, 12, "volume")?;
        let vol_statuses = as_str_col(&batch, 13, "volume_status")?;
        let is_closed = batch
            .column(14)
            .as_any()
            .downcast_ref::<BooleanArray>()
            .ok_or(ParquetStoreError::CorruptColumn("is_closed"))?;
        let qualities = as_str_col(&batch, 15, "quality_flag")?;
        let batch_ids = as_str_col(&batch, 16, "source_batch_id")?;
        let ingested = as_i64_col(&batch, 17, "ingested_at_utc")?;

        for row in 0..batch.num_rows() {
            let record = CandleRecord {
                venue: venues.value(row).to_string(),
                symbol: symbols.value(row).to_string(),
                timeframe: timeframes.value(row).to_string(),
                derived_from: if derived.is_null(row) {
                    None
                } else {
                    Some(derived.value(row).to_string())
                },
                open_time_utc: open_ts.value(row),
                close_time_utc: close_ts.value(row),
                price_basis: PriceBasis::parse(bases.value(row))?,
                price_scale: scales.value(row),
                open: opens.value(row),
                high: highs.value(row),
                low: lows.value(row),
                close: closes.value(row),
                volume: if volumes.is_null(row) {
                    None
                } else {
                    Some(volumes.value(row))
                },
                volume_status: VolumeStatus::parse(vol_statuses.value(row))?,
                is_closed: is_closed.value(row),
                quality_flag: QualityFlag::parse(qualities.value(row))?,
                source_batch_id: batch_ids.value(row).to_string(),
                ingested_at_utc: ingested.value(row),
            };
            record.validate()?;
            out.push(record);
        }
    }

    Ok(out)
}

fn as_str_col<'a>(
    batch: &'a RecordBatch,
    idx: usize,
    name: &'static str,
) -> Result<&'a StringArray, ParquetStoreError> {
    batch
        .column(idx)
        .as_any()
        .downcast_ref::<StringArray>()
        .ok_or(ParquetStoreError::CorruptColumn(name))
}

fn as_i64_col<'a>(
    batch: &'a RecordBatch,
    idx: usize,
    name: &'static str,
) -> Result<&'a Int64Array, ParquetStoreError> {
    batch
        .column(idx)
        .as_any()
        .downcast_ref::<Int64Array>()
        .ok_or(ParquetStoreError::CorruptColumn(name))
}
