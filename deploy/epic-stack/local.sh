#!/usr/bin/env bash
# Local servers for the Epic Stack migration: deploy/epic-stack/local.sh db|reset|old|new [sqlite|postgres]|stop
# The old app is the original on SQLite, as it ships. The new app runs on SQLite (its own copy of the seeded file) or
# on Postgres (database epic_new, restored from the same seed). Each app has its own copy of the seeded data, so one
# app's journeys never write to the other's pages. Both run in production mode with MOCKS=true and the original's
# made-up .env values (tests/mocks: email written to tests/fixtures/email, stored images read from tests/fixtures/images).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$DIR/../.."
OLD="$DIR/old"
NEW="$ROOT/examples/epic-stack-markless"
# EPIC_DATA, EPIC_OLD_PORT, EPIC_NEW_PORT and EPIC_PG_PORT let a second copy run beside the first.
DATA="${EPIC_DATA:-$HOME/.mm-pg/epic-stack}"
OLD_PORT="${EPIC_OLD_PORT:-47340}"
NEW_PORT="${EPIC_NEW_PORT:-47350}"
PG_PORT="${EPIC_PG_PORT:-55442}"
PG=/opt/homebrew/opt/postgresql@17/bin
PG_URL=postgres://postgres@localhost:$PG_PORT/epic_new
set -a
. "$OLD/.env"
set +a
# PLAYWRIGHT_TEST_BASE_URL lifts the original's production rate limits (10 sign-in posts a minute) as its own tests do;
# the new app reads it the same way.
export NODE_ENV=production MOCKS=true PLAYWRIGHT_TEST_BASE_URL=1
export NODE_OPTIONS="--require=$ROOT/src/check/record-server.cjs"
stop() { [ -f "$DATA/$1.pid" ] && kill "$(cat "$DATA/$1.pid")" 2>/dev/null || true; rm -f "$DATA/$1.pid"; sleep 0.5; }
wait_for() { for _ in $(seq 1 60); do curl -s -o /dev/null "$1" && return 0; sleep 0.5; done; echo "no answer from $1" >&2; return 1; }
case "${1:-}" in
	db) "$PG/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" status >/dev/null || "$PG/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" start ;;
	reset)
		cp "$DATA/seed.db" "$OLD/prisma/data.db"
		cp "$DATA/seed.db" "$DATA/new.db"
		if "$PG/pg_ctl" -D "$DATA/pg" status >/dev/null 2>&1; then
			"$PG/pg_restore" -h localhost -p "$PG_PORT" -U postgres -d epic_new --clean --if-exists "$DATA/seed.dump"
		fi
		;;
	old) stop old; (cd "$OLD"; PORT=$OLD_PORT nohup node index.ts > "$DATA/old.log" 2>&1 & echo $! > "$DATA/old.pid"); wait_for http://localhost:$OLD_PORT/ ;;
	new)
		stop new
		# Build first when any source is newer than the build.
		if [ ! -f "$NEW/.output/server/index.mjs" ] || [ -n "$(find "$NEW" -path "$NEW/node_modules" -prune -o -path "$NEW/.output" -prune -o -path "$NEW/.migrate" -prune -o -type f -newer "$NEW/.output/server/index.mjs" -print -quit)" ]; then
			(cd "$NEW" && NODE_OPTIONS= HEAVY_MAX_WAIT=0 ~/.claude/bin/heavy npm run build > "$DATA/build.log" 2>&1) || { echo "build failed: $DATA/build.log" >&2; exit 1; }
		fi
		case "${2:-sqlite}" in
			sqlite) url="file:$DATA/new.db" ;;
			postgres) url="$PG_URL" ;;
			*) echo "usage: $0 new [sqlite|postgres]" >&2; exit 1 ;;
		esac
		(cd "$NEW"; DATABASE_URL="$url" PORT=$NEW_PORT EMAIL_FIXTURES_DIR="$OLD/tests/fixtures/email" IMAGE_FIXTURES_DIR="$OLD/tests/fixtures/images" \
			GITHUB_FIXTURES_DIR="$OLD/tests/fixtures/github" UPLOAD_DIR="$DATA/uploaded" \
			IMAGE_CACHE_DIR="$DATA/openimg" nohup node .output/server/index.mjs > "$DATA/new.log" 2>&1 & echo $! > "$DATA/new.pid")
		wait_for http://localhost:$NEW_PORT/
		;;
	stop) stop old; stop new ;;
	*) echo "usage: $0 db|reset|old|new [sqlite|postgres]|stop" >&2; exit 1 ;;
esac
