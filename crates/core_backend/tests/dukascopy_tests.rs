use core_backend::contracts::market_data::PriceBasis;
use core_backend::data_layer::csv_importer::{parse_ohlcv_csv, CsvImportOptions};
use core_backend::data_layer::dukascopy_adapter::{
    aggregate_dukascopy_ticks_to_candles, build_dukascopy_candle_url, build_dukascopy_tick_url,
    decode_dukascopy_candles_raw, decode_dukascopy_ticks_raw, dukascopy_scale_for_symbol,
    parse_dukascopy_gmt_timestamp_ms, DUKASCOPY_VENUE,
};
use core_backend::data_layer::session_calendar::ymd_hm_to_utc_ms;

#[test]
fn dukascopy_urls_use_zero_indexed_months_and_exact_scales() {
    assert_eq!(dukascopy_scale_for_symbol("XAUUSD"), 3);
    assert_eq!(dukascopy_scale_for_symbol("USDJPY"), 3);
    assert_eq!(dukascopy_scale_for_symbol("EUR/USD"), 5);
    assert_eq!(dukascopy_scale_for_symbol("GBPUSD"), 5);

    assert_eq!(
        build_dukascopy_tick_url("XAU/USD", 2026, 1, 5, 14).unwrap(),
        "https://datafeed.dukascopy.com/datafeed/XAUUSD/2026/00/05/14h_ticks.bi5"
    );
    assert_eq!(
        build_dukascopy_candle_url("EURUSD", 2026, 12, 21, PriceBasis::Bid).unwrap(),
        "https://datafeed.dukascopy.com/datafeed/EURUSD/2026/11/21/BID_candles_min_1.bi5"
    );
    assert!(build_dukascopy_candle_url("EURUSD", 2026, 12, 21, PriceBasis::Last).is_err());
}

#[test]
fn dukascopy_decodes_20byte_ticks_rejects_crossed_book_and_aggregates_bid_ask() {
    let hour_start = ymd_hm_to_utc_ms(2026, 12, 21, 10, 0);
    let mut raw = Vec::new();
    // Tick 1: offset 1000ms, ask=2650.250, bid=2650.000
    raw.extend_from_slice(&1000u32.to_be_bytes());
    raw.extend_from_slice(&2_650_250u32.to_be_bytes());
    raw.extend_from_slice(&2_650_000u32.to_be_bytes());
    raw.extend_from_slice(&1.5f32.to_be_bytes());
    raw.extend_from_slice(&2.0f32.to_be_bytes());
    // Tick 2: offset 15000ms, ask=2650.700, bid=2650.400
    raw.extend_from_slice(&15000u32.to_be_bytes());
    raw.extend_from_slice(&2_650_700u32.to_be_bytes());
    raw.extend_from_slice(&2_650_400u32.to_be_bytes());
    raw.extend_from_slice(&0.5f32.to_be_bytes());
    raw.extend_from_slice(&1.0f32.to_be_bytes());

    let ticks = decode_dukascopy_ticks_raw(&raw, hour_start).expect("decode ticks");
    assert_eq!(ticks.len(), 2);

    let bid_bars = aggregate_dukascopy_ticks_to_candles(&ticks, "XAUUSD", "1m", PriceBasis::Bid, "b1", hour_start + 60_000).unwrap();
    assert_eq!(bid_bars.len(), 1);
    assert_eq!(bid_bars[0].venue, DUKASCOPY_VENUE);
    assert_eq!(bid_bars[0].open, 2_650_000);
    assert_eq!(bid_bars[0].close, 2_650_400);

    let ask_bars = aggregate_dukascopy_ticks_to_candles(&ticks, "XAUUSD", "1m", PriceBasis::Ask, "b1", hour_start + 60_000).unwrap();
    assert_eq!(ask_bars[0].open, 2_650_250);
    assert_eq!(ask_bars[0].close, 2_650_700);

    // Crossed book (ask < bid) MUST be rejected loudly!
    let mut bad = Vec::new();
    bad.extend_from_slice(&1000u32.to_be_bytes());
    bad.extend_from_slice(&2_649_900u32.to_be_bytes());
    bad.extend_from_slice(&2_650_000u32.to_be_bytes());
    bad.extend_from_slice(&1.0f32.to_be_bytes());
    bad.extend_from_slice(&1.0f32.to_be_bytes());
    assert!(decode_dukascopy_ticks_raw(&bad, hour_start).is_err());
}

#[test]
fn dukascopy_decodes_24byte_oclh_1m_candles_in_exact_dukascopy_order() {
    let day_start = ymd_hm_to_utc_ms(2026, 12, 21, 0, 0);
    let mut raw = Vec::new();
    // Dukascopy order: (sec_offset, OPEN, CLOSE, LOW, HIGH, volume)
    raw.extend_from_slice(&60u32.to_be_bytes());
    raw.extend_from_slice(&108_500u32.to_be_bytes()); // O = 1.08500
    raw.extend_from_slice(&108_540u32.to_be_bytes()); // C = 1.08540
    raw.extend_from_slice(&108_480u32.to_be_bytes()); // L = 1.08480
    raw.extend_from_slice(&108_590u32.to_be_bytes()); // H = 1.08590
    raw.extend_from_slice(&12.5f32.to_be_bytes());

    let bars = decode_dukascopy_candles_raw(&raw, "EURUSD", day_start, PriceBasis::Bid, day_start + 120_000).unwrap();
    assert_eq!(bars.len(), 1);
    assert_eq!(bars[0].open, 108_500);
    assert_eq!(bars[0].close, 108_540);
    assert_eq!(bars[0].low, 108_480);
    assert_eq!(bars[0].high, 108_590);
    assert_eq!(bars[0].price_scale, 5);
}

#[test]
fn dukascopy_csv_with_dd_mm_yyyy_gmt_timestamps_imports_cleanly() {
    let csv = "\
Gmt time,Open,High,Low,Close,Volume
21.12.2026 10:00:00.000 GMT,1.08500,1.08580,1.08490,1.08560,120
21.12.2026 10:15:00.000 GMT,1.08560,1.08610,1.08540,1.08595,95
";
    assert_eq!(
        parse_dukascopy_gmt_timestamp_ms("21.12.2026 10:00:00.000 GMT").unwrap(),
        ymd_hm_to_utc_ms(2026, 12, 21, 10, 0)
    );
    let (candles, report) = parse_ohlcv_csv(
        csv,
        &CsvImportOptions {
            venue: DUKASCOPY_VENUE.to_string(),
            symbol: "EURUSD".to_string(),
            timeframe: "15m".to_string(),
            price_basis: PriceBasis::Bid,
            price_scale: 5,
            volume_scale: 0,
            ingested_at_utc: 1_800_000_000_000,
        },
    )
    .expect("parse dukascopy csv");

    assert_eq!(report.accepted_rows, 2);
    assert!(report.rejected_rows.is_empty());
    assert_eq!(candles[0].open, 108_500);
    assert_eq!(candles[1].close, 108_595);
}
