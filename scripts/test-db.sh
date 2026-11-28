#!/usr/bin/env bash
# Applies the Supabase migrations to a throwaway Postgres database and runs
# the row-level security tests against it.
#
# Usage: DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres scripts/test-db.sh
set -euo pipefail

: "${DATABASE_URL:?set DATABASE_URL to a Postgres server you can create databases on}"
DB="lc_test_$$"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

psql "$DATABASE_URL" -qc "create database $DB"
trap 'psql "$DATABASE_URL" -qc "drop database if exists $DB with (force)" >/dev/null' EXIT

TEST_URL="${DATABASE_URL%/*}/$DB"
run() { psql "$TEST_URL" -v ON_ERROR_STOP=1 -q -o /dev/null -f "$1"; }

run "$ROOT/supabase/tests/supabase_stubs.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "applying $(basename "$f")"
  run "$f"
done
run "$ROOT/supabase/tests/rls_test.sql"
