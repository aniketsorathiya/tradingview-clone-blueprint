use serde::{Deserialize, Serialize};

/// Session calendar for Crypto (24/7) and Forex / Spot Metals (DST-aware NY 17:00 rollover).
/// Used by DATA_LAYER to separate EXPECTED_CLOSED_SESSION from true MISSING_DATA_GAP.

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MarketClass {
    Crypto24x7,
    ForexSession,
    SpotMetalSession,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CalendarSpec {
    pub id: String,
    pub market_class: MarketClass,
    pub timezone: String,
    pub daily_rollover_hour: u8,
    pub daily_rollover_minute: u8,
    pub holiday_dates_iso: Vec<String>,
}

impl CalendarSpec {
    pub fn crypto_24x7() -> Self {
        Self {
            id: "crypto_24x7_utc".to_string(),
            market_class: MarketClass::Crypto24x7,
            timezone: "UTC".to_string(),
            daily_rollover_hour: 0,
            daily_rollover_minute: 0,
            holiday_dates_iso: Vec::new(),
        }
    }

    /// Standard FX / Gold (XAUUSD) weekly session:
    /// Opens Sunday 17:00 America/New_York, closes Friday 17:00 America/New_York.
    /// Daily rollover anchor aligns at 17:00 America/New_York (matches TradingView FX/Gold 1D bars).
    pub fn fx_gold_ny_1700(holidays: Vec<String>) -> Self {
        Self {
            id: "fx_gold_ny_1700".to_string(),
            market_class: MarketClass::SpotMetalSession,
            timezone: "America/New_York".to_string(),
            daily_rollover_hour: 17,
            daily_rollover_minute: 0,
            holiday_dates_iso: holidays,
        }
    }

    /// Returns true if the market is expected to be OPEN for the interval starting at `open_time_utc` (ms).
    pub fn is_open_utc(&self, open_time_utc_ms: i64) -> bool {
        if self.market_class == MarketClass::Crypto24x7 {
            return true;
        }
        let ny = utc_ms_to_ny_datetime(open_time_utc_ms);
        let iso_date = format!("{:04}-{:02}-{:02}", ny.year, ny.month, ny.day);
        if self.holiday_dates_iso.iter().any(|h| h == &iso_date) {
            return false;
        }
        let minute_of_day = u32::from(ny.hour) * 60 + u32::from(ny.minute);
        let open_min = u32::from(self.daily_rollover_hour) * 60 + u32::from(self.daily_rollover_minute);
        match ny.weekday_sun0 {
            // Saturday: closed all day.
            6 => false,
            // Sunday: closed until 17:00 NY.
            0 => minute_of_day >= open_min,
            // Friday: open until 17:00 NY (exclusive).
            5 => minute_of_day < open_min,
            // Monday-Thursday: open.
            _ => true,
        }
    }

    /// Returns the UTC ms timestamp of the trading day start containing `utc_ms`.
    pub fn daily_bucket_start_utc(&self, utc_ms: i64) -> i64 {
        if self.market_class == MarketClass::Crypto24x7 {
            const DAY_MS: i64 = 86_400_000;
            return utc_ms.div_euclid(DAY_MS) * DAY_MS;
        }
        let ny = utc_ms_to_ny_datetime(utc_ms);
        let minute_of_day = u32::from(ny.hour) * 60 + u32::from(ny.minute);
        let anchor_min = u32::from(self.daily_rollover_hour) * 60 + u32::from(self.daily_rollover_minute);
        let (mut y, mut m, mut d) = (ny.year, ny.month, ny.day);
        if minute_of_day < anchor_min {
            let prev = civil_from_days(days_from_civil(y, m, d) - 1);
            y = prev.0;
            m = prev.1;
            d = prev.2;
        }
        ny_local_to_utc_ms(y, m, d, self.daily_rollover_hour, self.daily_rollover_minute)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LocalDateTime {
    pub year: i32,
    pub month: u8,
    pub day: u8,
    pub hour: u8,
    pub minute: u8,
    pub weekday_sun0: u8, // 0 = Sun .. 6 = Sat
}

/// US Eastern DST rule (since 2007):
/// Starts 2nd Sunday of March 02:00 EST (07:00 UTC), ends 1st Sunday of November 02:00 EDT (06:00 UTC).
pub fn is_ny_dst_utc_ms(utc_ms: i64) -> bool {
    let dt = utc_ms_to_utc_datetime(utc_ms);
    let dst_start_day = nth_weekday_of_month(dt.year, 3, 0, 2); // 2nd Sun in March
    let dst_end_day = nth_weekday_of_month(dt.year, 11, 0, 1); // 1st Sun in Nov
    let start_utc = ymd_hm_to_utc_ms(dt.year, 3, dst_start_day, 7, 0);
    let end_utc = ymd_hm_to_utc_ms(dt.year, 11, dst_end_day, 6, 0);
    utc_ms >= start_utc && utc_ms < end_utc
}

pub fn utc_ms_to_ny_datetime(utc_ms: i64) -> LocalDateTime {
    let offset_hours = if is_ny_dst_utc_ms(utc_ms) { -4_i64 } else { -5_i64 };
    utc_ms_to_utc_datetime(utc_ms + offset_hours * 3_600_000)
}

pub fn ny_local_to_utc_ms(year: i32, month: u8, day: u8, hour: u8, minute: u8) -> i64 {
    // 17:00 NY is safely away from 02:00 transition; test EDT first, verify with EST fallback.
    let as_edt = ymd_hm_to_utc_ms(year, month, day, hour, minute) + 4 * 3_600_000;
    if is_ny_dst_utc_ms(as_edt) {
        return as_edt;
    }
    ymd_hm_to_utc_ms(year, month, day, hour, minute) + 5 * 3_600_000
}

fn nth_weekday_of_month(year: i32, month: u8, target_sun0: u8, n: u8) -> u8 {
    let first_days = days_from_civil(year, month, 1);
    let first_wd = weekday_from_days(first_days);
    let offset = (i32::from(target_sun0) - i32::from(first_wd)).rem_euclid(7) as u8;
    1 + offset + 7 * (n - 1)
}

fn utc_ms_to_utc_datetime(utc_ms: i64) -> LocalDateTime {
    const DAY_MS: i64 = 86_400_000;
    let days = utc_ms.div_euclid(DAY_MS);
    let rem_ms = utc_ms.rem_euclid(DAY_MS);
    let (year, month, day) = civil_from_days(days);
    let total_min = rem_ms / 60_000;
    let hour = (total_min / 60) as u8;
    let minute = (total_min % 60) as u8;
    let weekday_sun0 = weekday_from_days(days);
    LocalDateTime {
        year,
        month,
        day,
        hour,
        minute,
        weekday_sun0,
    }
}

pub fn ymd_hm_to_utc_ms(year: i32, month: u8, day: u8, hour: u8, minute: u8) -> i64 {
    let days = days_from_civil(year, month, day);
    days * 86_400_000 + i64::from(hour) * 3_600_000 + i64::from(minute) * 60_000
}

/// Howard Hinnant's exact civil-to-days algorithm (days since 1970-01-01).
fn days_from_civil(y: i32, m: u8, d: u8) -> i64 {
    let y = i64::from(y) - if m <= 2 { 1 } else { 0 };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let m = i64::from(m);
    let d = i64::from(d);
    let doy = (153 * (m + if m > 2 { -3 } else { 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// Howard Hinnant's exact days-to-civil algorithm.
fn civil_from_days(z: i64) -> (i32, u8, u8) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = mp + if mp < 10 { 3 } else { -9 };
    let year = y + if m <= 2 { 1 } else { 0 };
    (year as i32, m as u8, d as u8)
}

fn weekday_from_days(days_since_epoch: i64) -> u8 {
    // 1970-01-01 was Thursday (4).
    (days_since_epoch + 4).rem_euclid(7) as u8
}
