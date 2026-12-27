#!/usr/bin/env bash
# Local servers for the Atomic CRM port (examples/atomic-crm-LOG.md, "Set-up"):
#   deploy/atomic-crm/local.sh db          colima, the original's Supabase (outside hosts blocked), the port's Postgres
#   deploy/atomic-crm/local.sh seed-port   (once) the port's two seeds from the original's restored seed
#   deploy/atomic-crm/local.sh reset       every database back to the seed: the original's, the port's Postgres and SQLite
#   deploy/atomic-crm/local.sh old         the original's built front end on :47350
#   deploy/atomic-crm/local.sh old-without-left-out   the same on :47351 with the controls left out of the port hidden
#   deploy/atomic-crm/local.sh new pg|sqlite   the port's build on :47360 on that database
#   deploy/atomic-crm/local.sh build       the port's production build
#   deploy/atomic-crm/local.sh stop        stops the servers this script started (by pid); `db-stop` stops Supabase and colima
# A Nitro server with an open database pool does not exit on SIGTERM, so a server is stopped with SIGKILL (by its pid).
# Each side has its own database, so writes one side's journeys make never reach the other's pages.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$DIR/../.."
APP="$ROOT/examples/atomic-crm-markless"
OLD="$DIR/old"
DATA="$HOME/.mm-pg/atomic-crm"
PGBIN=/opt/homebrew/opt/postgresql@17/bin
PGPORT=55437
OLD_DB="postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres"
NEW_PG="postgres://postgres@localhost:$PGPORT/atomic_crm"
NEW_SQLITE="$DATA/port.db"
export ADMIN_EMAIL=janedoe@atomic.dev ADMIN_PASSWORD=atomic-crm-demo MEMBER_EMAIL=anibal.corkery37@hotmail.com MEMBER_PASSWORD=atomic-crm-demo
mkdir -p "$DATA"

stop() { [ -f "$DATA/$1.pid" ] && kill -9 "$(cat "$DATA/$1.pid")" 2>/dev/null || true; rm -f "$DATA/$1.pid"; sleep 0.3; }
wait_for() { for _ in $(seq 1 120); do curl -s -o /dev/null "$1" && return 0; sleep 0.5; done; echo "no answer from $1" >&2; return 1; }

restore_old() {
	psql "$OLD_DB" -qX -v ON_ERROR_STOP=1 -c "set client_min_messages = warning; truncate auth.users, public.sales, public.companies, public.contacts, public.contact_notes, public.deals, public.deal_notes, public.tags, public.tasks, public.configuration, public.favicons_excluded_domains, public.user_invitations cascade"
	# pg_restore 17 sets transaction_timeout, which the original's Postgres 15 does not know: that one error is expected.
	pg_restore -d "$OLD_DB" --data-only --disable-triggers "$DATA/seed.dump" 2>&1 | grep -v -e transaction_timeout -e 'errors ignored' || true
	# Storage objects (avatars and logos uploaded by a check) go with the rows.
	psql "$OLD_DB" -qX -c "delete from storage.objects where bucket_id = 'attachments'" >/dev/null 2>&1 || true
}

case "${1:-}" in
	db)
		colima status >/dev/null 2>&1 || colima start --cpu 6 --memory 12 --disk 60
		(cd "$OLD" && npx supabase status >/dev/null 2>&1 || npx supabase start)
		"$DIR/block-outside.sh" >/dev/null
		[ -d "$DATA/pg" ] || "$PGBIN/initdb" -D "$DATA/pg" -U postgres --auth=trust -E UTF8 --locale=C >/dev/null
		"$PGBIN/pg_ctl" -D "$DATA/pg" status >/dev/null || "$PGBIN/pg_ctl" -D "$DATA/pg" -l "$DATA/pg.log" -o "-p $PGPORT -k /tmp" start
		;;
	seed-port)
		restore_old
		"$PGBIN/psql" -h localhost -p $PGPORT -U postgres -qc "drop database if exists atomic_crm_seed" -c "create database atomic_crm_seed"
		(cd "$APP" && SOURCE_URL="$OLD_DB" DATABASE_URL="postgres://postgres@localhost:$PGPORT/atomic_crm_seed" node scripts/load-seed.ts)
		"$PGBIN/pg_dump" -h localhost -p $PGPORT -U postgres -Fc atomic_crm_seed -f "$DATA/port-seed.pgdump"
		rm -f "$DATA/port-seed.db"
		(cd "$APP" && SOURCE_URL="$OLD_DB" DATABASE_URL="file:$DATA/port-seed.db" node scripts/load-seed.ts)
		sqlite3 "$DATA/port-seed.db" "pragma wal_checkpoint(truncate); pragma journal_mode = delete;" >/dev/null
		;;
	reset)
		restore_old
		"$PGBIN/psql" -h localhost -p $PGPORT -U postgres -qc "drop database if exists atomic_crm with (force)" -c "create database atomic_crm"
		"$PGBIN/pg_restore" -h localhost -p $PGPORT -U postgres -d atomic_crm "$DATA/port-seed.pgdump"
		rm -f "$NEW_SQLITE" "$NEW_SQLITE-wal" "$NEW_SQLITE-shm"
		cp "$DATA/port-seed.db" "$NEW_SQLITE"
		;;
	old)
		stop old
		(nohup node "$DIR/serve-old.mjs" 47350 > "$DATA/old.log" 2>&1 & echo $! > "$DATA/old.pid")
		wait_for http://localhost:47350/
		;;
	old-without-left-out)   # beside it on :47351, for LEFT_OUT_HIDDEN=1 local.sh check (serve-old.mjs)
		stop old-without
		(nohup node "$DIR/serve-old.mjs" 47351 --without-left-out > "$DATA/old-without.log" 2>&1 & echo $! > "$DATA/old-without.pid")
		wait_for http://localhost:47351/
		;;
	old-without-store-keys)   # and one more on :47352, for WITHOUT_STORE_KEYS=1 local.sh check: what a check finds behind that key
		stop old-keys
		(nohup node "$DIR/serve-old.mjs" 47352 --without-left-out --without-store-keys > "$DATA/old-keys.log" 2>&1 & echo $! > "$DATA/old-keys.pid")
		wait_for http://localhost:47352/
		;;
	build)
		(cd "$APP" && npm run build)
		;;
	new)
		stop new
		case "${2:-}" in
			pg) URL="$NEW_PG" ;;
			sqlite) URL="file:$NEW_SQLITE" ;;
			*) echo "usage: $0 new pg|sqlite" >&2; exit 1 ;;
		esac
		(cd "$APP"; DATABASE_URL="$URL" ATOMIC_BLOCK_OUTSIDE=1 ATOMIC_E2E="${ATOMIC_E2E:-0}" PORT=47360 HOST=127.0.0.1 \
			NODE_OPTIONS="--require $ROOT/src/check/record-server.cjs" nohup node .output/server/index.mjs > "$DATA/new.log" 2>&1 & echo $! > "$DATA/new.pid")
		wait_for http://localhost:47360/login
		;;
	check)
		# A whole check without holding the dev server: a frozen copy of the build and of the seed, served on 47361 with
		# the request recorder; the original's database restored first. Writes are held back on both sides: the check
		# aborts the original's (its API is another origin) and would send the port's, whose later pages then show them. local.sh check pg|sqlite <log> [check options]; CHECK_PAGES=2 checks two pages at once
		DB="${2:-}"; LOG="${3:?log file}"; shift 3
		restore_old
		STAMP=$(date +%s)
		FROZEN="$DATA/check-output-$STAMP"
		cp -R "$APP/.output" "$FROZEN"
		case "$DB" in
			sqlite) cp "$DATA/port-seed.db" "$DATA/check-$STAMP.db"; URL="file:$DATA/check-$STAMP.db" ;;
			pg)
				"$PGBIN/psql" -h localhost -p $PGPORT -U postgres -qc "drop database if exists atomic_crm_check with (force)" -c "create database atomic_crm_check"
				"$PGBIN/pg_restore" -h localhost -p $PGPORT -U postgres -d atomic_crm_check "$DATA/port-seed.pgdump"
				URL="postgres://postgres@localhost:$PGPORT/atomic_crm_check" ;;
			*) echo "usage: $0 check pg|sqlite <log> [check options]" >&2; exit 1 ;;
		esac
		stop check
		(cd "$APP"; DATABASE_URL="$URL" ATOMIC_BLOCK_OUTSIDE=1 PORT=47361 HOST=127.0.0.1 \
			NODE_OPTIONS="--require $ROOT/src/check/record-server.cjs" nohup node "$FROZEN/server/index.mjs" > "$DATA/check-server.log" 2>&1 & echo $! > "$DATA/check.pid")
		wait_for http://localhost:47361/login
		(cd "$APP" && HEAVY_MAX_WAIT=0 ~/.claude/bin/heavy node "$ROOT/src/cli.ts" check --old "http://localhost:$([ -n "${WITHOUT_STORE_KEYS:-}" ] && echo 47352 || { [ -n "${LEFT_OUT_HIDDEN:-}" ] && echo 47351 || echo 47350; })" --new http://localhost:47361 \
			--source "$OLD" --new-source . --auth .migrate/auth.json --block marmelab.com --block www.gravatar.com --block favicon.show --stand-in-pictures \
			--concurrency "${CHECK_PAGES:-1}" --server-clock --hold-writes "$@" > "$LOG" 2>&1; echo "exit $?" >> "$LOG")
		stop check
		echo "frozen build and data kept for this run: $FROZEN ($DB)" >> "$LOG"
		;;
	stop) stop old; stop old-without; stop old-keys; stop new ;;   # a running `check` stops its own server
	db-stop)
		"$PGBIN/pg_ctl" -D "$DATA/pg" stop || true
		(cd "$OLD" && npx supabase stop) || true
		colima stop || true
		;;
	*) echo "usage: $0 db|seed-port|reset|old|new pg|sqlite|build|check pg|sqlite <log>|stop|db-stop" >&2; exit 1 ;;
esac
