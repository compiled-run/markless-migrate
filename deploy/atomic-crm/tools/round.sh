#!/usr/bin/env bash
# What is run after every change, on the build in examples/atomic-crm-markless/.output, on both databases: the original's
# specs, the scenarios, the features, and the comparisons with the original (which must be up: local.sh db, old, old-without-left-out).
# Each step has a fresh copy of the seed (nothing is deleted: ~/.mm-pg/atomic-crm/run-*.db, databases atomic_crm_run_*), served
# on :47360 in place of local.sh new. It says only what is wrong, and each step's count.   deploy/atomic-crm/tools/round.sh [sqlite|pg]
# TOOLS="choices forms" runs only those of the last part.
set -uo pipefail
cd "$(dirname "$0")/../../.."
DATA="$HOME/.mm-pg/atomic-crm"
eval "$(grep -E '^(PGBIN|PGPORT)=' deploy/atomic-crm/local.sh)"
STAMP=$(date +%s)
serve() {
	kill -9 "$(cat "$DATA/new.pid" 2>/dev/null)" 2>/dev/null
	sleep 0.5
	local name="$STAMP-$2" url
	case "$1" in
		sqlite) cp "$DATA/port-seed.db" "$DATA/run-$name.db" && url="file:$DATA/run-$name.db" ;;
		pg)
			local db="atomic_crm_run_${name//-/_}"
			"$PGBIN/psql" -h localhost -p "$PGPORT" -U postgres -qc "create database $db" && "$PGBIN/pg_restore" -h localhost -p "$PGPORT" -U postgres -d "$db" "$DATA/port-seed.pgdump"
			url="postgres://postgres@localhost:$PGPORT/$db" ;;
	esac
	if curl -s -o /dev/null http://127.0.0.1:47360/; then echo "another server answers on :47360; stop it first" >&2; exit 1; fi
	(cd examples/atomic-crm-markless || exit 1; DATABASE_URL="$url" ATOMIC_E2E="${3:-0}" ATOMIC_BLOCK_OUTSIDE=1 PORT=47360 HOST=127.0.0.1 nohup node .output/server/index.mjs > "$DATA/new.log" 2>&1 & echo $! > "$DATA/new.pid")
	for _ in $(seq 1 60); do curl -sf -o /dev/null http://127.0.0.1:47360/login && return; sleep 0.25; done
	echo "the port does not answer on :47360" >&2
	exit 1
}
tool() { node "deploy/atomic-crm/tools/$1.mjs" "${@:2}" 2>&1; }
for db in ${1:-sqlite pg}; do
	echo "== $db"
	serve "$db" specs 1
	HEAVY_MAX_WAIT=0 ~/.claude/bin/heavy bash deploy/atomic-crm/e2e/run.sh 2>&1 | grep -E '^ +[0-9]+ (passed|failed|skipped|flaky)|^ +[0-9]+\) '
	serve "$db" scenarios
	tool scenarios http://127.0.0.1:47360 | grep -E '^FAIL|passed'
	serve "$db" features
	tool features > "/tmp/atomic-crm-features-$db.log"
	grep -E '^FAIL' "/tmp/atomic-crm-features-$db.log" | cut -c1-240
	echo "$(grep -c '^ok' "/tmp/atomic-crm-features-$db.log") features work"
	serve "$db" compared
	tool popup-places http://127.0.0.1:47360 | tail -3
	for t in board-filters board-drag deletes exports; do tool "$t" | grep -vE '^(same|identical)'; done
	for t in ${TOOLS:-rows choices forms board-moves save-edits task-saves back back-soon reopen typing open-while presses answers list-options popup-keys dialog-keys widths quiet my-profile list-presses list-links signed-out settings-form form-checks contact-show notices board-menu dashboard deal-dialogs company-tabs}; do
		serve "$db" "$t"
		tool "$t" http://127.0.0.1:47360 > "/tmp/atomic-crm-$t-$db.log" || echo "$t ended with an error"
		grep -E 'FAIL|WRONG|APART|pageerror|Error:' "/tmp/atomic-crm-$t-$db.log" | cut -c1-240
		# Some tools say only their sum ("8 cases, 19 steps, 0 apart").
		echo "$t: $(grep -E '^[0-9]+ cases, [0-9]+ steps, [0-9]+ apart$' "/tmp/atomic-crm-$t-$db.log" || echo "$(grep -cE '^(ok|same)|: goes on' "/tmp/atomic-crm-$t-$db.log") ok")"
	done
done
serve sqlite dev
