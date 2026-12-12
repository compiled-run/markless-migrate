#!/usr/bin/env bash
# Serves the old site's production build (fetch-old.sh) on http://localhost:4000, as `next start` does. With OLD_WORKERS=n
# (n > 1), n copies of `next start` answer on the next n ports, each request to the next copy in turn (round-robin.ts).
# In front of either, static-front.ts answers the build's static files (/_next/static) as the server answered them once
# at start, so a page's own code is never waiting behind the server's renders.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-4000}"
WORKERS="${OLD_WORKERS:-1}"
cd "$DIR/old/apps/v4"
# A build made before freeze-old.mjs existed is frozen here; a page rendered on request reads the same fixtures as the build.
node "$DIR/freeze-old.mjs" .
export NODE_OPTIONS="--import $DIR/old-fixtures.mjs${NODE_OPTIONS:+ $NODE_OPTIONS}"
# Waits until each origin given answers.
answers() { for o in "$@"; do for _ in $(seq 1 240); do curl -s -o /dev/null "$o/" && break; sleep 0.5; done; done; }
inner=$((PORT + WORKERS + 1))
if [ "$WORKERS" -le 1 ]; then
	./node_modules/.bin/next start --port "$inner" &
else
	origins=()
	for i in $(seq 1 "$WORKERS"); do
		./node_modules/.bin/next start --port $((PORT + i)) &
		origins+=("http://127.0.0.1:$((PORT + i))")
	done
	answers "${origins[@]}"
	node "$DIR/round-robin.ts" "$inner" "${origins[@]}" &
fi
answers "http://127.0.0.1:$inner"
exec env -u NODE_OPTIONS node "$DIR/static-front.ts" "$PORT" "http://127.0.0.1:$inner" .next/static /_next/static
