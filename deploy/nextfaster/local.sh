#!/usr/bin/env bash
# Local servers for the NextFaster port: deploy/nextfaster/local.sh data|db|old-build|old|new [postgres|sqlite]|stop|db-stop
# One Postgres cluster of its own (port 55462), one database per app, the same made-up catalogue in both (catalogue.mjs).
# The original runs unedited: local-services.cjs answers Neon, Upstash and Vercel Blob inside its process and blocks every other host.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
OLD="$DIR/old"
NEW="$ROOT/examples/nextfaster-markless"
DATA="${NEXTFASTER_DATA:-$HOME/.mm-pg/nextfaster}"
PG=/opt/homebrew/opt/postgresql@17/bin
PGPORT_LOCAL=55462
OLD_PORT="${OLD_PORT:-47370}"
NEW_PORT="${NEW_PORT:-47380}"
export LOCAL_PICTURES="$DATA/catalogue/pictures"
mkdir -p "$DATA"
# Stops only the server this script started: the pid it wrote down, and only while that pid still listens on our port.
stop() {
	local pid
	pid="$(cat "$DATA/$1.pid" 2>/dev/null || true)"
	if [ -n "$pid" ] && lsof -nP -a -p "$pid" -iTCP:"$2" -sTCP:LISTEN > /dev/null 2>&1; then
		kill "$pid"
		for _ in $(seq 1 40); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
	fi
	: > "$DATA/$1.pid"
}
wait_for() { for _ in $(seq 1 120); do curl -s -o /dev/null "$1" && return 0; sleep 0.25; done; echo "no answer from $1" >&2; return 1; }
psql() { "$PG/psql" -q -v ON_ERROR_STOP=1 -h localhost -p "$PGPORT_LOCAL" -U postgres "$@"; }
old_env() {
	export DATABASE_URL=postgres://shop:shop@db.nextfaster.invalid/shop LOCAL_POSTGRES_URL="postgres://postgres@localhost:$PGPORT_LOCAL/nextfaster_old"
	export KV_REST_API_URL=https://kv.nextfaster.invalid KV_REST_API_TOKEN=local AUTH_SECRET=local-made-up-secret-for-tests-only
	export VERCEL_ENV=preview VERCEL_BRANCH_URL=shop.nextfaster.invalid PORT="$OLD_PORT" NEXT_TELEMETRY_DISABLED=1
	export NODE_OPTIONS="--require=$DIR/local-services.cjs"
}
case "${1:-}" in
	db)
		[ -d "$DATA/pg" ] || "$PG/initdb" -D "$DATA/pg" -U postgres --auth=trust --locale=C --encoding=UTF8 > "$DATA/initdb.log"
		"$PG/pg_ctl" -D "$DATA/pg" status > /dev/null || "$PG/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -o "-p $PGPORT_LOCAL" -w start > /dev/null
		;;
	data)
		"$0" db
		node "$DIR/catalogue.mjs" "$DATA/catalogue"
		load() {
			psql -d postgres -c "DROP DATABASE IF EXISTS $1" -c "CREATE DATABASE $1"
			(cd "$DATA/catalogue" && psql -d "$1" -f "$DIR/postgres.sql" > /dev/null)
		}
		load nextfaster_old & one=$!
		load nextfaster_new & two=$!
		node "$DIR/sqlite.mjs" "$DATA/catalogue" "$DATA/seed.db" & three=$!
		wait "$one"; wait "$two"; wait "$three"
		cp "$DATA/seed.db" "$DATA/new.db"
		;;
	old-build)
		# Its cached queries outlive a build, so new data would not show.
		[ ! -d "$OLD/.next/cache/fetch-cache" ] || rm -r "$OLD/.next/cache/fetch-cache"
		(old_env; cd "$OLD" && ~/.claude/bin/heavy node_modules/.bin/next build > "$DATA/old-build.log" 2>&1) || { tail -40 "$DATA/old-build.log"; exit 1; } ;;
	old)
		stop old "$OLD_PORT"
		(old_env; cd "$OLD"; NODE_ENV=production nohup node node_modules/next/dist/bin/next start -p "$OLD_PORT" > "$DATA/old.log" 2>&1 & echo $! > "$DATA/old.pid")
		wait_for "http://localhost:$OLD_PORT/"
		;;
	new)
		kind="${2:-postgres}"
		case "$kind" in
			postgres) port="$NEW_PORT"; url="postgres://postgres@localhost:$PGPORT_LOCAL/nextfaster_new" ;;
			sqlite) port="$((NEW_PORT + 1))"; url="file:$DATA/new.db" ;;
			*) echo "new postgres or new sqlite" >&2; exit 1 ;;
		esac
		stop "new-$kind" "$port"
		[ "$kind" = postgres ] || [ -f "$DATA/new.db" ] || cp "$DATA/seed.db" "$DATA/new.db"
		# From a copy, so the next build does not pull files from under a server that is running.
		rsync -a --delete "$NEW/.output/" "$DATA/build-$kind/"
		(cd "$DATA/build-$kind"; DATABASE_URL="$url" PORT="$port" AUTH_SECRET=local-made-up-secret-for-tests-only PICTURES="$LOCAL_PICTURES" PICTURE_CACHE="$DATA/pictures-new" \
			NODE_ENV=production nohup node server/index.mjs > "$DATA/new-$kind.log" 2>&1 & echo $! > "$DATA/new-$kind.pid")
		wait_for "http://localhost:$port/robots.txt"
		;;
	stop) stop old "$OLD_PORT"; stop new-postgres "$NEW_PORT"; stop new-sqlite "$((NEW_PORT + 1))" ;;
	db-stop) "$PG/pg_ctl" -D "$DATA/pg" -m fast stop ;;
	*) echo "usage: $0 data|db|old-build|old|new [postgres|sqlite]|stop|db-stop" >&2; exit 1 ;;
esac
