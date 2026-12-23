#!/bin/bash
# Runs both versions beside each other, only on this machine.
#   local.sh old|new [database]   start one (default database: umami, the seeded one)
#   local.sh stop old|new         stop the one this script started
#   local.sh reset <database>     put a test database back to the empty schema with the first admin
# UMAMI_OLD is a clone of umami-software/umami at 71b7be54, built; UMAMI_DATA holds logs and process ids.
set -euo pipefail
here=$(cd "$(dirname "$0")/../.." && pwd)
data=${UMAMI_DATA:-$HOME/.mm-pg/umami}
old=${UMAMI_OLD:-$HOME/scratch/port-umami/umami}
pg=${UMAMI_PG:-postgresql://postgres@127.0.0.1:55490}
export APP_SECRET=umami-port-local-only DISABLE_TELEMETRY=1 NEXT_TELEMETRY_DISABLED=1 DISABLE_UPDATES=1 NODE_ENV=production HOSTNAME=127.0.0.1
TWO_FACTOR_ENCRYPTION_KEY=$(printf "0123456789abcdef%.0s" 1 2 3 4); export TWO_FACTOR_ENCRYPTION_KEY # made up, for this machine only

# The settings of the original's docker-compose.test.yml, for its API suite.
[ -n "${SUITE:-}" ] && export DISABLE_BOT_CHECK=1 MCP_ENABLED=1 APP_SECRET=umami-api-test-secret

start() { # name port database directory command...
  local name=$1 port=$2 database=$3 dir=$4; shift 4
  if curl -s -o /dev/null -m 1 "http://127.0.0.1:$port/"; then echo "$port is already in use"; exit 1; fi
  case $database in file:*) export DATABASE_URL=$database ;; *) export DATABASE_URL="$pg/$database" ;; esac
  cd "$dir"
  PORT=$port HOST=127.0.0.1 nohup "$@" >"$data/$name.log" 2>&1 &
  echo $! >"$data/$name.pid"
  for _ in $(seq 60); do
    curl -s -o /dev/null -m 1 "http://127.0.0.1:$port/api/heartbeat" && { echo "$name on :$port ($database)"; return; }
    kill -0 "$(cat "$data/$name.pid")" 2>/dev/null || break
    sleep 0.25
  done
  tail -20 "$data/$name.log"; exit 1
}

case ${1:-} in
  old) start "old${3:-}" "${OLD_PORT:-47540}" "${2:-umami}" "$old/.next/standalone" node server.js ;;
  new) start "new${3:-}" "${NEW_PORT:-47550}" "${2:-umami}" "$here/examples/umami-markless" env TZ=UTC node "${UMAMI_OUTPUT:-.output}/server/index.mjs" ;;
  stop)
    pid=$(cat "$data/$2.pid")
    kill "$pid"
    for _ in $(seq 40); do kill -0 "$pid" 2>/dev/null || exit 0; sleep 0.25; done
    echo "$2 ($pid) is still running"; exit 1 ;;
  reset)
    case $2 in umami_test_*) ;; *) echo "only umami_test_* is reset"; exit 1 ;; esac
    psql "$pg/postgres" -q -v ON_ERROR_STOP=1 -c "drop database if exists $2 with (force)" -c "create database $2 template umami_empty" ;;
  *) sed -n 2,7p "$0"; exit 1 ;;
esac
