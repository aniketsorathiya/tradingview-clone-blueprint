use core_backend::contracts::market_data::{
    CandleRecord, PriceBasis, QualityFlag, VolumeStatus,
};
use core_backend::data_layer::parquet_store::{
    compute_dataset_hash, read_candles_parquet, write_candles_parquet, ParquetStoreError,
};
use tempfile::tempdir;

fn sample_candle(open_ts: i64, volume: Option<i64>, volume_status: VolumeStatus, venue: &str) -> CandleRecord {
    CandleRecord {
        venue: venue.to_string(),
        symbol: "XAUUSD".to_string(),
        timeframe: "1m".to_string(),
        derived_from: None,
        open_time_utc: open_ts,
        close_time_utc: open_ts + 60_000,
        price_basis: PriceBasis::Bid,
        price_scale: 3,
        open: 2_650_100,
        high: 2_650_900,
        low: 2_649_800,
        close: 2_650_450,
        volume,
        volume_status,
        is_closed: true,
        quality_flag: QualityFlag::Verified,
        source_batch_id: "batch_smoke_001".to_string(),
        ingested_at_utc: open_ts + 61_000,
    }
}

#[test]
fn parquet_round_trip_preserves_exact_scaled_prices_missing_volume_and_hash() {
    let dir = tempdir().expect("tempdir");
    let parquet_path = dir.path().join("xauusd_1m_smoke.parquet");

    let input = vec![
        sample_candle(1_700_000_040_000, Some(15), VolumeStatus::Reported, "dukascopy"),
        sample_candle(1_700_000_100_000, None, VolumeStatus::Missing, "dukascopy"),
        sample_candle(1_700_000_160_000, Some(0), VolumeStatus::ZeroReported, "dukascopy"),
    ];

    let written_hash = write_candles_parquet(&parquet_path, &input).expect("write parquet");
    let read_back = read_candles_parquet(&parquet_path).expect("read parquet");

    assert_eq!(read_back, input);
    assert_eq!(compute_dataset_hash(&read_back), written_hash);
    assert_eq!(read_back[1].volume, None);
    assert_eq!(read_back[1].volume_status, VolumeStatus::Missing);
}

#[test]
fn parquet_writer_rejects_mixed_venues_and_non_monotonic_timestamps() {
    let dir = tempdir().expect("tempdir");
    let path = dir.path().join("bad.parquet");

    let mixed = vec![
        sample_candle(1_700_000_040_000, Some(1), VolumeStatus::Reported, "dukascopy"),
        sample_candle(1_700_000_100_000, Some(1), VolumeStatus::Reported, "oanda"),
    ];
    let err = write_candles_parquet(&path, &mixed).unwrap_err();
    assert!(matches!(err, ParquetStoreError::MixedVenue { .. }));

    let dup_ts = vec![
        sample_candle(1_700_000_040_000, Some(1), VolumeStatus::Reported, "dukascopy"),
        sample_candle(1_700_000_040_000, Some(2), VolumeStatus::Reported, "dukascopy"),
    ];
    let err2 = write_candles_parquet(&path, &dup_ts).unwrap_err();
    assert!(matches!(err2, ParquetStoreError::NonMonotonicTimestamp { .. }));
}

#[test]
fn parquet_writer_rejects_invented_ohlc_violation() {
    let dir = tempdir().expect("tempdir");
    let path = dir.path().join("invalid_ohlc.parquet");

    let mut bad = sample_candle(1_700_000_040_000, Some(1), VolumeStatus::Reported, "dukascopy");
    bad.high = 2_640_000; // impossible: below open/close

    let err = write_candles_parquet(&path, &[bad]).unwrap_err();
    assert!(matches!(err, ParquetStoreError::Contract(_)));
}
