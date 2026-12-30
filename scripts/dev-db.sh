#!/usr/bin/env bash
set -euo pipefail

docker compose up -d postgres
echo "PostgreSQL is starting on localhost:5432."
