#!/usr/bin/env python3
"""
Official Dukascopy historical 1-minute candle downloader (Python 3 stdlib only — ZERO extra deps).

- Strictly honest: downloads real `.bi5` LZMA files from datafeed.dukascopy.com.
- Never invents, interpolates, or fills missing hours/days.
- Uses exact Dukascopy O,C,L,H 24-byte big-endian format & 0-indexed month URLs.
- Supports both CSV file output (`--out`) AND structured JSON stdout (`--json`) for the live app proxy.
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import json
import lzma
import os
import struct
import sys
import urllib.error
import urllib.request

POINT_SCALES = {
    "XAUUSD": 3,
    "XAGUSD": 3,
    "USDJPY": 3,
    "GBPJPY": 3,
    "EURJPY": 3,
    "AUDJPY": 3,
    "CADJPY": 3,
    "CHFJPY": 3,
    "NZDJPY": 3,
}


def scale_for_symbol(symbol: str) -> int:
    s = "".join(ch for ch in symbol.upper() if ch.isalnum())
    if s in POINT_SCALES:
        return POINT_SCALES[s]
    if s.startswith(("XAU", "XAG")) or s.endswith("JPY"):
        return 3
    return 5


def build_url(symbol: str, day: dt.date, basis: str) -> str:
    sym = "".join(ch for ch in symbol.upper() if ch.isalnum())
    mm0 = day.month - 1  # Dukascopy months are 0-indexed (00=Jan .. 11=Dec)
    return f"https://datafeed.dukascopy.com/datafeed/{sym}/{day.year:04d}/{mm0:02d}/{day.day:02d}/{basis}_candles_min_1.bi5"


def decode_candles(raw_lzma: bytes, day: dt.date, scale: int) -> list[tuple[str, str, str, str, str, str]]:
    if not raw_lzma:
        return []
    data = lzma.decompress(raw_lzma)
    if len(data) % 24 != 0:
        raise ValueError(f"Unexpected decompressed length {len(data)} (not multiple of 24 bytes)")
    day_start = dt.datetime(day.year, day.month, day.day, tzinfo=dt.timezone.utc)
    divisor = 10 ** scale
    rows = []
    # Dukascopy 1m candle record order: (sec_offset, open, close, low, high, volume)
    for sec, o_raw, c_raw, l_raw, h_raw, vol in struct.iter_unpack(">IIIIIf", data):
        ts = day_start + dt.timedelta(seconds=sec)
        rows.append((
            ts.strftime("%Y-%m-%dT%H:%M:%SZ"),
            f"{o_raw / divisor:.{scale}f}",
            f"{h_raw / divisor:.{scale}f}",
            f"{l_raw / divisor:.{scale}f}",
            f"{c_raw / divisor:.{scale}f}",
            f"{vol:.2f}",
        ))
    return rows


def main() -> int:
    parser = argparse.ArgumentParser(description="Download real Dukascopy 1m historical candles into Meridian Chart.")
    parser.add_argument("--symbol", required=True, help="e.g. XAUUSD, EURUSD, GBPUSD, USDJPY")
    parser.add_argument("--start", required=True, help="Start UTC date YYYY-MM-DD")
    parser.add_argument("--end", required=True, help="End UTC date YYYY-MM-DD (inclusive)")
    parser.add_argument("--basis", choices=["BID", "ASK"], default="BID")
    parser.add_argument("--out", help="Output CSV path (required unless --json is set)")
    parser.add_argument("--json", action="store_true", help="Emit JSON {csv, priceScale, skippedDays, sourceBatchId, rowCount} to stdout")
    args = parser.parse_args()

    if not args.json and not args.out:
        print("ERROR: provide either --out <path> or --json", file=sys.stderr)
        return 2

    start_d = dt.date.fromisoformat(args.start)
    end_d = dt.date.fromisoformat(args.end)
    if end_d < start_d:
        print("ERROR: --end must be >= --start", file=sys.stderr)
        return 2

    scale = scale_for_symbol(args.symbol)
    sym = "".join(ch for ch in args.symbol.upper() if ch.isalnum())
    all_rows = []
    skipped_days = []

    cache_root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".local_data", "dukascopy_cache")
    day = start_d
    today_utc = dt.datetime.now(dt.timezone.utc).date()
    while day <= end_d:
        url = build_url(sym, day, args.basis)
        cache_path = os.path.join(cache_root, sym, f"{day.year:04d}", f"{day.month - 1:02d}", f"{day.day:02d}_{args.basis}.bi5")
        raw: bytes | None = None

        # Use verified local .bi5 cache for completed past days to avoid Dukascopy 503 rate limits.
        if day < today_utc and os.path.exists(cache_path) and os.path.getsize(cache_path) > 0:
            with open(cache_path, "rb") as cf:
                raw = cf.read()
            if not args.json:
                print(f"[CACHE] {day} {sym} {args.basis}: loaded {len(raw)} bytes from local cache")

        if raw is None:
            import time
            req = urllib.request.Request(
                url,
                headers={"User-Agent": "Mozilla/5.0 (compatible; MeridianChart/0.1)"},
            )
            last_err: str | None = None
            for attempt in range(3):
                try:
                    with urllib.request.urlopen(req, timeout=8) as resp:
                        raw = resp.read()
                        if day < today_utc and raw:
                            os.makedirs(os.path.dirname(cache_path), exist_ok=True)
                            with open(cache_path + ".tmp", "wb") as cf:
                                cf.write(raw)
                            os.replace(cache_path + ".tmp", cache_path)
                        last_err = None
                        break
                except urllib.error.HTTPError as e:
                    if e.code == 404:
                        if not args.json:
                            print(f"[SKIP] {day} {sym} {args.basis}: 404 (no file — market closed or unavailable)")
                        skipped_days.append(f"{day}:404")
                        last_err = "SKIP_404"
                        break
                    last_err = f"Dukascopy HTTP {e.code} for {url}"
                    if e.code in (429, 500, 502, 503, 504) and attempt < 2:
                        time.sleep(0.8 * (2 ** attempt))
                        continue
                    break
                except Exception as e:
                    last_err = f"Dukascopy fetch failed (never inventing fallback data): {e}"
                    if attempt < 2:
                        time.sleep(0.8 * (2 ** attempt))
                        continue
                    break

            if last_err == "SKIP_404":
                day += dt.timedelta(days=1)
                continue
            if last_err is not None or raw is None:
                print(last_err or f"Empty Dukascopy response for {url}", file=sys.stderr)
                return 1

        try:
            day_rows = decode_candles(raw, day, scale)
            if not args.json:
                print(f"[OK]   {day} {sym} {args.basis}: {len(day_rows)} bars")
            all_rows.extend(day_rows)
        except Exception as e:
            print(f"Dukascopy decode failed for {day} (corrupt .bi5?): {e}", file=sys.stderr)
            return 1
        day += dt.timedelta(days=1)

    if not all_rows:
        print("0 bars available from Dukascopy for selected range (weekend/holiday or future date).", file=sys.stderr)
        return 1

    lines = ["time,open,high,low,close,volume"]
    for row in all_rows:
        lines.append(",".join(row))
    csv_text = "\n".join(lines) + "\n"
    sha = hashlib.sha256(csv_text.encode("utf-8")).hexdigest()[:16]

    if args.json:
        print(json.dumps({
            "venue": "dukascopy",
            "symbol": sym,
            "timeframe": "1m",
            "basis": args.basis.lower(),
            "priceScale": scale,
            "rowCount": len(all_rows),
            "skippedDays": skipped_days,
            "sourceBatchId": f"dukascopy_bi5:{sha}",
            "csv": csv_text,
        }))
        return 0

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["time", "open", "high", "low", "close", "volume"])
        w.writerows(all_rows)

    print(f"\nSaved {len(all_rows)} real Dukascopy bars -> {args.out} (scale={scale}, basis={args.basis}, sha256={sha})")
    if skipped_days:
        print(f"Skipped days (left as gaps/closures, never filled): {', '.join(skipped_days)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
