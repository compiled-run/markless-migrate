#!/usr/bin/env bash
# deploy/epic-stack/check-routes.sh <db> <group>:<route> ...: check one route at a time against freshly reset servers, each under a time
# limit, so one stuck page cannot hold the rest. One line per route is appended to routes-<db>.log as it ends; the full
# check output goes to route-logs/<db>/<slug>.log. The measuring stages are left out here (navigation
# timing and the slow-network table run up to hours a route by design, Lighthouse and first-interaction timing half of a
# route's time); the final --all runs keep them. CHECK_TOOL=<checkout> runs that checkout's checker instead of this one's.
# `<route>@anon` checks the route signed out only: a sign-in page sends a signed-in visitor to the home page, so its
# signed-in half is the home page's own check over again. NO_IPHONE=1 leaves out the taps on an iPhone (WebKit needs a
# logged-in desktop session on a Mac); such a line says so, and the route still owes them. The check's stage times are in the output ([profile] lines).
# The original is asked for at 127.0.0.1 and the port at localhost: on one host they would share cookies, and the original
# drops a session cookie it does not know.
set -uo pipefail
db=$1; shift
LIMIT=${ROUTE_LIMIT:-2400}
D=~/.mm-pg/epic-stack
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; ROOT="$(cd "$DIR/../.." && pwd)"
L="$DIR/local.sh"
TOOL=${CHECK_TOOL:-$ROOT}
APP="$ROOT/examples/epic-stack-markless"
phone=(); without=
[ -n "${NO_IPHONE:-}" ] && phone=(--touch android) && without=' (no iPhone taps)'
# IPHONE_TAPS=1 runs only the taps on an iPhone, for routes checked without them; the presses on the original come first, as they
# name what is tapped.
stages=()
[ -n "${IPHONE_TAPS:-}" ] && phone=(--touch iphone) && without=' (iPhone taps only)' && stages=(--no-motion --no-embeds --no-probes --no-control-parity --no-behaviours --no-media --no-shortcuts --no-long-press --no-reentry --no-layer-drag --no-navigation)
mkdir -p "$D/route-logs/$db"
[ -f "$DIR/accepted.json" ] && cp "$DIR/accepted.json" "$APP/.migrate/accepted.json"
for item in "$@"; do
	group=${item%%:*}; route=${item#*:}
	auth=(--auth migrate-auth.json); who=
	case "$route" in *@anon) route=${route%@anon}; auth=(); who=' (signed out)' ;; esac
	slug=$(printf '%s' "$route$who${IPHONE_TAPS:+ taps}" | tr -c 'A-Za-z0-9' '_')
	out="$D/route-logs/$db/$slug.log"
	start=$(date +%s)
	{ $L stop; $L reset; $L old && $L new "$db"; } > "$out.servers" 2>&1 || { echo "$(date +%H:%M) $group $route SERVERS-FAILED (see $out.servers)" >> "$D/routes-$db.log"; continue; }
	(cd "$APP" && MARKLESS_MIGRATE_PROFILE=1 SIGNED_IN_USERNAME=kody SIGNED_IN_PASSWORD=kodylovesyou HEAVY_MAX_WAIT=0 ~/.claude/bin/heavy \
		timeout -k 60 "$LIMIT" node "$TOOL/src/cli.ts" check --route "$route" \
		--old http://127.0.0.1:47340 --new http://localhost:47350 --source ../../deploy/epic-stack/old --new-source . --restore-old "$DIR/restore.sh old" --restore-new "$DIR/restore.sh new-$db" \
		${auth[@]+"${auth[@]}"} ${phone[@]+"${phone[@]}"} ${stages[@]+"${stages[@]}"} --concurrency 2 --no-nav-timing --no-slow-network --no-psi --no-load --no-responsiveness) > "$out" 2>&1
	code=$?
	# The owner's accepted difference (loading linked pages ahead), finding by finding, for this route's next run.
	(cd "$ROOT" && node deploy/epic-stack/accept-intended.mjs) > "$out.accepted" 2>&1
	verdict=$(cd "$ROOT" && node deploy/epic-stack/progress.mjs --route="$route" -v 2>/dev/null | grep -E '^(RED|ok|\?\?)' | tr '\n' ';')
	(cd "$ROOT" && node deploy/epic-stack/progress.mjs --route="$route" -v) > "$out.findings" 2>&1
	[ $code -eq 124 ] && verdict="TIMED OUT after ${LIMIT}s; $verdict"
	echo "$(date +%H:%M) $group $route$who$without exit=$code $(( $(date +%s) - start ))s $verdict" >> "$D/routes-$db.log"
done
$L stop
echo "$(date +%H:%M) done" >> "$D/routes-$db.log"
