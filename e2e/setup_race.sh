#!/usr/bin/env bash
# Starts 12 copies of the app's database setup at the same instant on
# an empty database, like Vercel starting several copies of the app
# on a fresh Neon database. Postgres rejects CREATE TABLEs that race
# each other, so this fails if the setup ever loses its lock
# (src/features/db/sql.ts).
#
#   RACE_SERVER=postgresql://postgres@127.0.0.1:5432 bash e2e/setup_race.sh
#
# RACE_SERVER is a Postgres server URL without a database name; the
# script creates and drops a database called setup_race there.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${RACE_SERVER:?Set RACE_SERVER, e.g. postgresql://postgres@127.0.0.1:5432}"
COPIES="${COPIES:-12}"
# Races don't collide every time; without the lock most rounds fail.
ROUNDS="${ROUNDS:-3}"
export DATABASE_URL="$RACE_SERVER/setup_race"

for round in $(seq 1 "$ROUNDS"); do
  psql "$RACE_SERVER/postgres" -q -c "DROP DATABASE IF EXISTS setup_race" \
    -c "CREATE DATABASE setup_race" 2>/dev/null
  # Give every copy time to load, then start them all together.
  export START_AT=$(( $(date +%s%3N) + 8000 ))
  results=$(mktemp)
  for _ in $(seq 1 "$COPIES"); do
    node_modules/.bin/tsx e2e/setup_once.ts >> "$results" 2>&1 &
  done
  wait || true
  ok=$(grep -c '^ok$' "$results" || true)
  if [ "$ok" -ne "$COPIES" ]; then
    echo "Database setup race, round $round: only $ok of $COPIES copies started cleanly:" >&2
    grep -v '^ok$' "$results" >&2 || true
    psql "$RACE_SERVER/postgres" -qc "DROP DATABASE IF EXISTS setup_race"
    exit 1
  fi
done
psql "$RACE_SERVER/postgres" -qc "DROP DATABASE IF EXISTS setup_race"
echo "Database setup race: $ROUNDS rounds of $COPIES copies all started cleanly"
