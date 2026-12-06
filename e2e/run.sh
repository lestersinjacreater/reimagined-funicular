#!/usr/bin/env bash
# Browser tests against a production server, the same way CI runs them.
#
#   npm run build
#   DATABASE_URL=postgresql://... npm run e2e
#
# DATABASE_URL must be a throwaway database: the tests create a tour,
# upload files and record views. E2E_DB (defaults to DATABASE_URL) is
# what psql uses for the database checks; point it straight at
# Postgres if DATABASE_URL goes through a pooler.
set -euo pipefail
cd "$(dirname "$0")/.."

: "${DATABASE_URL:?Set DATABASE_URL to a throwaway test database}"
export STUDIO_PASSWORD="${STUDIO_PASSWORD:-e2e-password}"
export E2E_DB="${E2E_DB:-$DATABASE_URL}"
PORT="${PORT:-3000}"
export BASE="http://localhost:$PORT"

if [ ! -f .next/BUILD_ID ]; then
  echo "No production build yet: run npm run build first." >&2
  exit 1
fi

rm -rf e2e/screenshots
node_modules/.bin/next start -p "$PORT" > e2e/server.log 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null || true' EXIT

for _ in $(seq 1 60); do
  curl -sf -o /dev/null "$BASE/" && break
  sleep 1
done
if ! curl -sf -o /dev/null "$BASE/"; then
  echo "The server didn't start:" >&2
  tail -30 e2e/server.log >&2
  exit 1
fi

status=0
python3 e2e/viewer.py || status=1
python3 e2e/studio.py || status=1
if [ "$status" -ne 0 ]; then
  echo "--- server log (last 40 lines)"
  tail -40 e2e/server.log
fi
exit "$status"
