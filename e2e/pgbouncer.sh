#!/usr/bin/env bash
# Starts PgBouncer in transaction mode in front of a local Postgres,
# the same kind of pooler Neon puts behind its pooled DATABASE_URL.
# CI runs the app through it so pooler-only bugs (prepared statements,
# session locks, SET) show up before production.
#
#   PG_PORT=5432 PGB_PORT=6543 PG_USER=postgres bash e2e/pgbouncer.sh
#
# Needs the pgbouncer package and a Postgres that trusts local
# connections (CI's service container does). Won't run as root.
set -euo pipefail

PG_HOST="${PG_HOST:-127.0.0.1}"
PG_PORT="${PG_PORT:-5432}"
PGB_PORT="${PGB_PORT:-6543}"
PG_USER="${PG_USER:-postgres}"
DIR="${PGB_DIR:-/tmp/pgbouncer-e2e}"

mkdir -p "$DIR"
printf '"%s" ""\n' "$PG_USER" > "$DIR/userlist.txt"
cat > "$DIR/pgbouncer.ini" <<EOF
[databases]
* = host=$PG_HOST port=$PG_PORT

[pgbouncer]
listen_addr = 127.0.0.1
listen_port = $PGB_PORT
auth_type = trust
auth_file = $DIR/userlist.txt
pool_mode = transaction
max_client_conn = 500
default_pool_size = 20
ignore_startup_parameters = extra_float_digits
logfile = $DIR/pgbouncer.log
pidfile = $DIR/pgbouncer.pid
unix_socket_dir =
EOF

pgbouncer -d "$DIR/pgbouncer.ini"
for _ in $(seq 1 20); do
  if psql "postgresql://$PG_USER@127.0.0.1:$PGB_PORT/postgres" -Atc "select 1" >/dev/null 2>&1; then
    echo "PgBouncer (transaction mode) on port $PGB_PORT"
    exit 0
  fi
  sleep 0.5
done
echo "PgBouncer didn't start:" >&2
cat "$DIR/pgbouncer.log" >&2
exit 1
