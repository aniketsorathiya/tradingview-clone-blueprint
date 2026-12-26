use core_backend::contracts::market_data::{PriceBasis, QualityFlag, VolumeStatus};
use core_backend::data_layer::aggregator::aggregate_candles;
use core_backend::data_layer::csv_importer::{parse_decimal_to_scaled, parse_ohlcv_csv, CsvImportOptions};
use core_backend::data_layer::gap_detector::{detect_gaps, GapKind};
use core_backend::data_layer::session_calendar::{ymd_hm_to_utc_ms, CalendarSpec};

#[test]
fn decimal_parser_prevents_float_drift_and_rejects_silent_truncation() {
    assert_eq!(parse_decimal_to_scaled("2650.125", 3).unwrap(), 2_650_125);
    assert_eq!(parse_decimal_to_scaled("2650.1", 3).unwrap(), 2_650_100);
    assert_eq!(parse_decimal_to_scaled("2650.12500", 3).unwrap(), 2_650_125);
    assert!(parse_decimal_to_scaled("2650.1254", 3).is_err());
}

#[test]
fn gap_detector_separates_gold_weekend_close_from_missing_wednesday_bar() {
    let cal = CalendarSpec::fx_gold_ny_1700(vec![]);

    // Friday 2026-12-18 21:00 UTC (= 16:00 NY EST, OPEN) -> Sunday 2026-12-20 22:00 UTC (= 17:00 NY EST, OPEN)
    let fri_16ny = ymd_hm_to_utc_ms(2026, 12, 18, 21, 0);
    let sun_17ny = ymd_hm_to_utc_ms(2026, 12, 20, 22, 0);
    // Wednesday 2026-12-23 10:00 UTC -> 12:00 UTC (11:00 UTC missing during OPEN session!)
    let wed_10 = ymd_hm_to_utc_ms(2026, 12, 23, 10, 0);
    let wed_12 = ymd_hm_to_utc_ms(2026, 12, 23, 12, 0);

    let csv = format!(
        "time,open,high,low,close,volume\n\
         {fri_16ny},2650.100,2652.000,2649.500,2651.000,100\n\
         {sun_17ny},2651.200,2653.000,2650.800,2652.400,80\n\
         {wed_10},2660.000,2661.000,2659.000,2660.500,50\n\
         {wed_12},2660.600,2662.000,2660.000,2661.800,60\n"
    );

    let (candles, report) = parse_ohlcv_csv(
        &csv,
        &CsvImportOptions {
            venue: "dukascopy".to_string(),
            symbol: "XAUUSD".to_string(),
            timeframe: "1h".to_string(),
            price_basis: PriceBasis::Bid,
            price_scale: 3,
            volume_scale: 0,
            ingested_at_utc: wed_12 + 1000,
        },
    )
    .expect("parse csv");

    assert_eq!(report.accepted_rows, 4);
    assert!(report.rejected_rows.is_empty());

    let gaps = detect_gaps(&candles, &cal);
    assert_eq!(gaps.len(), 3);
    assert_eq!(gaps[0].kind, GapKind::ExpectedClosedSession); // Weekend Fri 17 NY -> Sun 17 NY
    assert_eq!(gaps[1].kind, GapKind::MissingDataGap);        // Sun 18 NY -> Wed 10 UTC open gap
    assert_eq!(gaps[2].kind, GapKind::MissingDataGap);        // Wed 11 UTC missing bar
    assert_eq!(gaps[2].missing_bar_count, 1);
}

#[test]
fn csv_importer_quarantines_bad_ohlc_duplicates_and_preserves_missing_volume() {
    let csv = "\
time,open,high,low,close,volume
2026-12-22T10:00:00Z,35000.00,35100.00,34950.00,35050.00,12.5
2026-12-22T10:01:00Z,35050.00,35060.00,35070.00,35055.00,5.0
2026-12-22T10:01:00Z,35050.00,35080.00,35040.00,35070.00,
2026-12-22T10:00:00Z,35000.00,35010.00,34990.00,35005.00,1.0
2026-12-22T10:02:00Z,35070.00,35090.00,35060.00,35085.00,0
";
    let (candles, report) = parse_ohlcv_csv(
        csv,
        &CsvImportOptions {
            venue: "binance_spot".to_string(),
            symbol: "BTCUSDT".to_string(),
            timeframe: "1m".to_string(),
            price_basis: PriceBasis::Last,
            price_scale: 2,
            volume_scale: 2,
            ingested_at_utc: 1_700_000_000_000,
        },
    )
    .expect("parse");

    // Line 3 rejected (bad low > open/close), Line 5 rejected (duplicate timestamp 10:00)
    assert_eq!(report.accepted_rows, 3);
    assert_eq!(report.rejected_rows.len(), 2);
    assert_eq!(report.rejected_rows[0].line_number, 3);
    assert_eq!(report.duplicate_count, 1);

    assert_eq!(candles[1].volume, None);
    assert_eq!(candles[1].volume_status, VolumeStatus::Missing);
    assert_eq!(candles[2].volume, Some(0));
    assert_eq!(candles[2].volume_status, VolumeStatus::ZeroReported);
}

#[test]
fn aggregator_marks_incomplete_htf_bucket_as_partial_bar() {
    let cal = CalendarSpec::crypto_24x7();
    let t0 = ymd_hm_to_utc_ms(2026, 12, 22, 10, 0);
    // Only 3 of 4 15m bars present for 10:00-11:00 UTC -> 1h bar MUST be partial_bar!
    let csv = format!(
        "time,open,high,low,close,volume\n\
         {t0},100.00,105.00,99.00,102.00,10\n\
         {},102.00,108.00,101.00,107.00,20\n\
         {},107.00,107.50,98.00,103.00,30\n",
        t0 + 900_000,
        t0 + 1_800_000
    );
    let (base, _) = parse_ohlcv_csv(
        &csv,
        &CsvImportOptions {
            venue: "binance_spot".to_string(),
            symbol: "BTCUSDT".to_string(),
            timeframe: "15m".to_string(),
            price_basis: PriceBasis::Last,
            price_scale: 2,
            volume_scale: 0,
            ingested_at_utc: t0 + 3_600_000,
        },
    )
    .unwrap();

    let htf = aggregate_candles(&base, "1h", &cal).expect("aggregate");
    assert_eq!(htf.len(), 1);
    assert_eq!(htf[0].open, 10_000);
    assert_eq!(htf[0].high, 10_800);
    assert_eq!(htf[0].low, 9_800);
    assert_eq!(htf[0].close, 10_300);
    assert_eq!(htf[0].volume, Some(60));
    assert_eq!(htf[0].quality_flag, QualityFlag::PartialBar);
    assert!(!htf[0].is_closed);
}

#[test]
fn aggregator_marks_complete_htf_bucket_as_closed_and_verified() {
    let cal = CalendarSpec::crypto_24x7();
    let t0 = ymd_hm_to_utc_ms(2026, 12, 22, 10, 0);
    let csv = format!(
        "time,open,high,low,close,volume\n\
         {t0},100.00,101.00,99.00,100.50,10\n\
         {},100.50,102.00,100.00,101.50,10\n\
         {},101.50,103.00,101.00,102.00,10\n\
         {},102.00,102.50,101.50,102.25,10\n",
        t0 + 900_000,
        t0 + 1_800_000,
        t0 + 2_700_000
    );
    let (mut base, _) = parse_ohlcv_csv(
        &csv,
        &CsvImportOptions {
            venue: "binance_spot".to_string(),
            symbol: "BTCUSDT".to_string(),
            timeframe: "15m".to_string(),
            price_basis: PriceBasis::Last,
            price_scale: 2,
            volume_scale: 0,
            ingested_at_utc: t0 + 3_600_000,
        },
    )
    .unwrap();
    for c in &mut base {
        c.quality_flag = QualityFlag::Verified;
    }

    let htf = aggregate_candles(&base, "1h", &cal).expect("aggregate");
    assert_eq!(htf.len(), 1);
    assert_eq!(htf[0].quality_flag, QualityFlag::Verified);
    assert!(htf[0].is_closed);
}
