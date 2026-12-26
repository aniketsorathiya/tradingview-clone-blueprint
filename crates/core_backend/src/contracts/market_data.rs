use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Mirrors src/contracts/marketData.ts field-for-field.
/// ZERO invented data: every candle requires explicit venue, basis, scale, batch hash, and valid OHLC.

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PriceBasis {
    Last,
    Bid,
    Ask,
    Mid,
}

impl PriceBasis {
    pub fn as_str(self) -> &'static str {
        match self {
            PriceBasis::Last => "last",
            PriceBasis::Bid => "bid",
            PriceBasis::Ask => "ask",
            PriceBasis::Mid => "mid",
        }
    }

    pub fn parse(s: &str) -> Result<Self, ContractError> {
        match s {
            "last" => Ok(PriceBasis::Last),
            "bid" => Ok(PriceBasis::Bid),
            "ask" => Ok(PriceBasis::Ask),
            "mid" => Ok(PriceBasis::Mid),
            other => Err(ContractError::InvalidEnum {
                field: "price_basis",
                value: other.to_string(),
            }),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum VolumeStatus {
    Reported,
    ZeroReported,
    Missing,
}

impl VolumeStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            VolumeStatus::Reported => "reported",
            VolumeStatus::ZeroReported => "zero_reported",
            VolumeStatus::Missing => "missing",
        }
    }

    pub fn parse(s: &str) -> Result<Self, ContractError> {
        match s {
            "reported" => Ok(VolumeStatus::Reported),
            "zero_reported" => Ok(VolumeStatus::ZeroReported),
            "missing" => Ok(VolumeStatus::Missing),
            other => Err(ContractError::InvalidEnum {
                field: "volume_status",
                value: other.to_string(),
            }),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QualityFlag {
    Verified,
    UnverifiedImport,
    PartialBar,
    OutOfOrderFlagged,
    LateRevision,
}

impl QualityFlag {
    pub fn as_str(self) -> &'static str {
        match self {
            QualityFlag::Verified => "verified",
            QualityFlag::UnverifiedImport => "unverified_import",
            QualityFlag::PartialBar => "partial_bar",
            QualityFlag::OutOfOrderFlagged => "out_of_order_flagged",
            QualityFlag::LateRevision => "late_revision",
        }
    }

    pub fn parse(s: &str) -> Result<Self, ContractError> {
        match s {
            "verified" => Ok(QualityFlag::Verified),
            "unverified_import" => Ok(QualityFlag::UnverifiedImport),
            "partial_bar" => Ok(QualityFlag::PartialBar),
            "out_of_order_flagged" => Ok(QualityFlag::OutOfOrderFlagged),
            "late_revision" => Ok(QualityFlag::LateRevision),
            other => Err(ContractError::InvalidEnum {
                field: "quality_flag",
                value: other.to_string(),
            }),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CandleRecord {
    pub venue: String,
    pub symbol: String,
    pub timeframe: String,
    pub derived_from: Option<String>,
    pub open_time_utc: i64,
    pub close_time_utc: i64,
    pub price_basis: PriceBasis,
    pub price_scale: u8,
    pub open: i64,
    pub high: i64,
    pub low: i64,
    pub close: i64,
    pub volume: Option<i64>,
    pub volume_status: VolumeStatus,
    pub is_closed: bool,
    pub quality_flag: QualityFlag,
    pub source_batch_id: String,
    pub ingested_at_utc: i64,
}

#[derive(Debug, Error, PartialEq, Eq)]
pub enum ContractError {
    #[error("Field '{field}' cannot be empty")]
    EmptyField { field: &'static str },
    #[error("Invalid value '{value}' for enum field '{field}'")]
    InvalidEnum { field: &'static str, value: String },
    #[error("close_time_utc ({close_ts}) must be strictly greater than open_time_utc ({open_ts})")]
    InvalidTimeRange { open_ts: i64, close_ts: i64 },
    #[error("price_scale ({0}) must be within 0..=12")]
    InvalidScale(u8),
    #[error("OHLC invariant violated: low ({low}) > min(open={open}, close={close})")]
    LowAboveBody { low: i64, open: i64, close: i64 },
    #[error("OHLC invariant violated: high ({high}) < max(open={open}, close={close})")]
    HighBelowBody { high: i64, open: i64, close: i64 },
    #[error("Missing volume must be None (never defaulted to 0)")]
    MissingVolumeNotNull,
    #[error("Non-missing volume_status requires a non-negative integer volume")]
    VolumeUnexpectedlyNull,
    #[error("volume_status='zero_reported' requires volume == 0, got {0}")]
    ZeroReportedMismatch(i64),
    #[error("Negative volume ({0}) is not allowed")]
    NegativeVolume(i64),
}

impl CandleRecord {
    pub fn validate(&self) -> Result<(), ContractError> {
        if self.venue.trim().is_empty() {
            return Err(ContractError::EmptyField { field: "venue" });
        }
        if self.symbol.trim().is_empty() {
            return Err(ContractError::EmptyField { field: "symbol" });
        }
        if self.timeframe.trim().is_empty() {
            return Err(ContractError::EmptyField { field: "timeframe" });
        }
        if self.source_batch_id.trim().is_empty() {
            return Err(ContractError::EmptyField {
                field: "source_batch_id",
            });
        }
        if self.open_time_utc < 0 || self.close_time_utc <= self.open_time_utc {
            return Err(ContractError::InvalidTimeRange {
                open_ts: self.open_time_utc,
                close_ts: self.close_time_utc,
            });
        }
        if self.price_scale > 12 {
            return Err(ContractError::InvalidScale(self.price_scale));
        }
        let body_min = self.open.min(self.close);
        let body_max = self.open.max(self.close);
        if self.low > body_min {
            return Err(ContractError::LowAboveBody {
                low: self.low,
                open: self.open,
                close: self.close,
            });
        }
        if self.high < body_max {
            return Err(ContractError::HighBelowBody {
                high: self.high,
                open: self.open,
                close: self.close,
            });
        }
        match (self.volume_status, self.volume) {
            (VolumeStatus::Missing, Some(_)) => return Err(ContractError::MissingVolumeNotNull),
            (VolumeStatus::Missing, None) => {}
            (VolumeStatus::ZeroReported, Some(0)) => {}
            (VolumeStatus::ZeroReported, Some(v)) => return Err(ContractError::ZeroReportedMismatch(v)),
            (VolumeStatus::ZeroReported, None) | (VolumeStatus::Reported, None) => {
                return Err(ContractError::VolumeUnexpectedlyNull)
            }
            (VolumeStatus::Reported, Some(v)) if v < 0 => {
                return Err(ContractError::NegativeVolume(v))
            }
            (VolumeStatus::Reported, Some(_)) => {}
        }
        Ok(())
    }
}
