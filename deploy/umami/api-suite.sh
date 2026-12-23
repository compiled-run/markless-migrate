#!/bin/bash
# Runs the original's API suite against the port: api-suite.sh [postgres|sqlite]
# Three parts at once, each with its own server and its own empty database, because the suite turns global settings on and off.
# The third is two-factor.spec.ts alone: it waits about a minute for new one-time codes, while the others answer in seconds.
set -euo pipefail
here=$(cd "$(dirname "$0")/../.." && pwd)
app=$here/examples/umami-markless
kind=${1:-postgres}
log=$(mktemp -d)
status=0
for part in 1 2 3; do
  (
    export SUITE=1 NEW_PORT=$((47560 + part))
    if [ "$kind" = sqlite ]; then
      cp "$app/.cache/empty.db" "$log/$part.db"
      database=file:$log/$part.db
    else
      database=umami_test_part$part
      "$here/deploy/umami/local.sh" reset "$database"
    fi
    "$here/deploy/umami/local.sh" new "$database" "-part$part"
    cd "$app"
    if [ $part = 3 ]; then tests=two-factor; else tests="--shard=$part/2 $(cd tests/api && ls *.spec.ts | grep -v two-factor | tr '\n' ' ')"; fi
    PLAYWRIGHT_JSON_OUTPUT_NAME=$log/$part.json PLAYWRIGHT_BASE_URL=http://127.0.0.1:$NEW_PORT ~/.claude/bin/heavy npx playwright test -c playwright.api.config.ts --reporter=line,json $tests || true
    "$here/deploy/umami/local.sh" stop "new-part$part"
  ) >"$log/$part.log" 2>&1 &
done
wait
for part in 1 2 3; do grep -aE "^ +\[api\] ›|^ +[0-9]+ (passed|failed|skipped|did not run)|already in use" "$log/$part.log" || { tail -20 "$log/$part.log"; status=1; }; done
node -e '
const slow = [];
const walk = (suite) => { (suite.suites ?? []).forEach(walk); for (const spec of suite.specs ?? []) slow.push([spec.tests[0].results[0]?.duration ?? 0, spec.title]); };
for (const part of [1, 2, 3]) try { walk(JSON.parse(require("fs").readFileSync(`${process.argv[1]}/${part}.json`))); } catch {}
console.log("slowest:"); for (const [ms, title] of slow.sort((a, b) => b[0] - a[0]).slice(0, 3)) console.log(`  ${(ms / 1000).toFixed(1)} s ${title.slice(0, 90)}`);' "$log"
echo "logs: $log"
exit $status
