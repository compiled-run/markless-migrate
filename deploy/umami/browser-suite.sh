#!/bin/bash
# Runs the original's browser suite against the port, on an empty database: browser-suite.sh [postgres|sqlite]
set -euo pipefail
here=$(cd "$(dirname "$0")/../.." && pwd)
app=$here/examples/umami-markless
export NEW_PORT=47564
if [ "${1:-postgres}" = sqlite ]; then
  dir=$(mktemp -d); cp "$app/.cache/empty.db" "$dir/e2e.db"; database=file:$dir/e2e.db
else
  database=umami_test_part1; "$here/deploy/umami/local.sh" reset "$database"
fi
"$here/deploy/umami/local.sh" new "$database" -e2e
trap '"$here/deploy/umami/local.sh" stop new-e2e' EXIT
cd "$app"
PLAYWRIGHT_SKIP_WEB_SERVER=1 PLAYWRIGHT_BASE_URL=http://127.0.0.1:$NEW_PORT ~/.claude/bin/heavy npx playwright test -c playwright.config.ts --reporter=line --workers=3 "${@:2}"
