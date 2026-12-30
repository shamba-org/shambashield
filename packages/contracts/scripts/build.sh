#!/usr/bin/env bash
# Build the CoverPool Wasm with Stellar CLI 30.0.1 / soroban-sdk 30.0.0.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

rustup target add wasm32v1-none
cargo build --release --target wasm32v1-none
echo "Wasm output: target/wasm32v1-none/release/cover_pool.wasm"
