#!/bin/bash
# Runs the original's API suite against the port: api-suite.sh [postgres|sqlite]
# Three parts at once, each with its own server and its own empty database, because the suite turns global settings on and off.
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
    PLAYWRIGHT_BASE_URL=http://127.0.0.1:$NEW_PORT ~/.claude/bin/heavy npx playwright test -c playwright.api.config.ts --reporter=line --shard=$part/3 || true
    "$here/deploy/umami/local.sh" stop "new-part$part"
  ) >"$log/$part.log" 2>&1 &
done
wait
for part in 1 2 3; do grep -aE "^ +\[api\] ›|^ +[0-9]+ (passed|failed|skipped|did not run)|already in use" "$log/$part.log" || { tail -20 "$log/$part.log"; status=1; }; done
echo "logs: $log"
exit $status
