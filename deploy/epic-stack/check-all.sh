#!/usr/bin/env bash
# deploy/epic-stack/check-all.sh <sqlite|postgres> [more check options]: the whole check, every route in scope, every stage. A run that stopped
# goes on where it was: each finished route is kept (--resume) and an unfinished one goes on (--continue-dir). FRESH=1 starts over.
# One page at a time: each of Kody's note pages deletes its note and has it put back, and every other one shows the list it is in.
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
# Every address `check --all` would take, but for what the owner put out of scope: the port answers those with its 404 page, and one of
# them could be the page that tries out the header's controls for all the others. Delete targets.all.json to have the list written anew.
[ -s "$D/targets.all.json" ] || HEAVY_MAX_WAIT=0 ~/.claude/bin/heavy node "$TOOL/src/cli.ts" check --all --write-targets "$D/targets.all.json" --old http://127.0.0.1:47340 --new http://localhost:47350 --source ../../deploy/epic-stack/old > "$D/targets.txt" 2>&1 || { tail -3 "$D/targets.txt" >&2; exit 1; }
node -e '
const { readFileSync, writeFileSync } = require("fs"); const [from, to] = process.argv.slice(1); const t = JSON.parse(readFileSync(from));
const out = (r) => /^\/(admin\/cache|webauthn|settings\/profile\/(two-factor|passkeys|photo))(\/|$)/.test(new URL(typeof r === "string" ? r : r.route, "http://x").pathname);
const left = []; for (const k of Object.keys(t)) t[k] = t[k].filter((r) => !out(r) || (left.push(typeof r === "string" ? r : r.route), false));
writeFileSync(to, JSON.stringify(t, null, "\t")); console.log(`${t.routes.length} pages, ${t.endpoints.length} endpoints, ${t.redirects.length} redirects; out of scope: ${[...new Set(left)].join(" ")}`);' "$D/targets.all.json" "$D/targets.json" | tee -a "$D/all-$db.log"
MARKLESS_MIGRATE_PROFILE=1 SIGNED_IN_USERNAME=kody SIGNED_IN_PASSWORD=kodylovesyou HEAVY_MAX_WAIT=0 ~/.claude/bin/heavy node "$TOOL/src/cli.ts" check --targets "$D/targets.json" \
	--old http://127.0.0.1:47340 --new http://localhost:47350 --source ../../deploy/epic-stack/old --new-source . \
	--restore-old "$DIR/restore.sh old" --restore-new "$DIR/restore.sh new-$db" --auth migrate-auth.json --concurrency ${CONCURRENCY:-1} \
	--continue-dir "$D/all-$db.parts" ${going[@]+"${going[@]}"} "$@" >> "$D/all-$db.log" 2>&1
code=$?
"$DIR/local.sh" stop
exit $code
