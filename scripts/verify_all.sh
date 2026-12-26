#!/usr/bin/env bash
set -euo pipefail

echo "=== Meridian Chart — Full Verification Gate (All Phases) ==="
echo "[1/4] TypeScript strict check..."
pnpm typecheck

echo "[2/4] Frontend unit & module tests (Vitest — Data Layer, Replay Firewall, Drawings, 15 Indicators, Pine VM, Layout Sync, Alerts, Perf Guard, Ctrl+S)..."
pnpm test

echo "[3/4] Production frontend bundle (Vite)..."
pnpm build

echo "[4/4] Rust core_backend tests (SQLite WAL v2, Ctrl+S Atomic Save, Pre-migration Backup, Parquet/SHA-256, DST Calendar, Gap Detector, HTF Aggregator, CSV Importer)..."
cargo test -p core_backend

echo "=== ALL VERIFICATION GATES PASSED ==="
