#!/usr/bin/env bash
# Build the CoverPool Wasm with Stellar CLI 30.0.1 / soroban-sdk 30.0.0.
#
# soroban-sdk 30 refuses a plain `cargo build`; the contract must be built
# with `stellar contract build`.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

STELLAR_VERSION="$(stellar --version | head -n 1)"
if ! printf '%s' "$STELLAR_VERSION" | grep -q '^stellar 30\.0\.1'; then
  echo "error: expected Stellar CLI 30.0.1, got: ${STELLAR_VERSION}" >&2
  exit 1
fi

rustup target add wasm32v1-none
stellar contract build --manifest-path "$ROOT/Cargo.toml"
echo "Wasm output: $ROOT/target/wasm32v1-none/release/cover_pool.wasm"
