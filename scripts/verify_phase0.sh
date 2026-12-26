#!/usr/bin/env bash
set -euo pipefail

echo "=== Meridian Chart — Phase 0 Verification Gate ==="
echo "[1/4] TypeScript strict check..."
pnpm typecheck

echo "[2/4] Frontend contract tests (Vitest)..."
pnpm test

echo "[3/4] Production frontend bundle..."
pnpm build

echo "[4/4] Rust core_backend tests (SQLite WAL + integrity + Parquet + SHA-256)..."
cargo test -p core_backend

echo "=== Phase 0 Core Gate PASSED ==="
