#!/usr/bin/env bash
# deploy/epic-stack/check-all.sh <sqlite|postgres> [more check options]: the whole check, every route, every stage. A run that stopped
# goes on where it was: each finished route is kept (--resume) and an unfinished one goes on (--continue-dir). FRESH=1 starts over.
# CHECK_TOOL=<checkout> runs that checkout's checker. Output: ~/.mm-pg/epic-stack/all-<db>.log, one line a route as it ends.
set -uo pipefail
db=$1; shift
D=~/.mm-pg/epic-stack
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; ROOT="$(cd "$DIR/../.." && pwd)"
TOOL=${CHECK_TOOL:-$ROOT}
APP="$ROOT/examples/epic-stack-markless"
going=(--resume); [ -n "${FRESH:-}" ] && going=()
cp "$DIR/accepted.json" "$APP/.migrate/accepted.json"
# Values for the addresses no crawl finds. The admin cache (:cacheKey) is out of scope and stays without one.
echo '{"username":"kody","noteId":"d27a197e","provider":"github"}' > "$APP/.migrate/samples.json"
{ "$DIR/local.sh" stop; "$DIR/local.sh" reset; "$DIR/local.sh" old && "$DIR/local.sh" new "$db"; } > "$D/all-$db.servers" 2>&1 || { echo "servers failed: $D/all-$db.servers" >&2; exit 1; }
cd "$APP"
MARKLESS_MIGRATE_PROFILE=1 SIGNED_IN_USERNAME=kody SIGNED_IN_PASSWORD=kodylovesyou HEAVY_MAX_WAIT=0 ~/.claude/bin/heavy node "$TOOL/src/cli.ts" check --all \
	--old http://127.0.0.1:47340 --new http://localhost:47350 --source ../../deploy/epic-stack/old --new-source . \
	--restore-old "$DIR/restore.sh old" --restore-new "$DIR/restore.sh new-$db" --auth migrate-auth.json --concurrency 2 \
	--continue-dir "$D/all-$db.parts" ${going[@]+"${going[@]}"} "$@" >> "$D/all-$db.log" 2>&1
code=$?
"$DIR/local.sh" stop
exit $code
