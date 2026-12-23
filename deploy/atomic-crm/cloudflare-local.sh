#!/usr/bin/env bash
# The port as Cloudflare would run it, on this machine only: the cloudflare-module build in the real Workers runtime
# (wrangler dev, local mode, no account), D1 in a folder of its own, behind the guard's own gate (user: any, password: local).
#   deploy/atomic-crm/cloudflare-local.sh build          the port's Cloudflare build, kept in $DATA/output
#   deploy/atomic-crm/cloudflare-local.sh seed           the made-up data as one SQL script (from old/, fetch-old.sh)
#   deploy/atomic-crm/cloudflare-local.sh start [n]      a fresh seeded copy on port 47380+n (n: 0 by default); E2E=1 opens the specs' own endpoint,
#                                                        OPEN_RATES=1 lifts the gate's rate limits,
#                                                        D1_DELAY=<ms> FAR=<ms> make each call to D1 and each request take longer
#   deploy/atomic-crm/cloudflare-local.sh restart [n]    the same copy and data in a new process
#   deploy/atomic-crm/cloudflare-local.sh stop [n]
# Local mode enforces neither the CPU limit nor the subrequest limit. The entry put in front (measure-entry.mjs) counts the
# calls to D1, fails a request over the guard's limit as Cloudflare would, and says the count in the header x-d1-calls.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$DIR/../.."
APP="$ROOT/examples/atomic-crm-markless"
OLD="$DIR/old"
DATA="${DATA:-$HOME/.mm-pg/atomic-crm-cf}"
WRANGLER="$ROOT/node_modules/wrangler/wrangler-dist/cli.js"
# No account is read or asked for, whatever this machine is signed in to.
export CLOUDFLARE_API_TOKEN=local-only CLOUDFLARE_ACCOUNT_ID=local-only WRANGLER_SEND_METRICS=false
mkdir -p "$DATA"
N="${2:-0}"
RUN="$DATA/run-$N"
PORT=$((47380 + N))
CONFIG="$RUN/output/server/wrangler.json"

stop() {
	[ -f "$RUN/pid" ] || return 0
	local pid children; pid="$(cat "$RUN/pid")"; children="$(pgrep -P "$pid" || true)"
	kill "$pid" 2>/dev/null || true
	for _ in $(seq 1 30); do kill -0 "$pid" 2>/dev/null || break; sleep 0.1; done
	# wrangler sometimes never finishes its shutdown, and its workerd keeps the port.
	for p in "$pid" $children; do kill -9 "$p" 2>/dev/null || true; done
	rm -f "$RUN/pid"
}

serve() {
	(cd "$RUN" && exec nohup node --no-warnings "$WRANGLER" dev --local --config "$CONFIG" --persist-to "$RUN/state" --ip 127.0.0.1 --port "$PORT" --inspector-port $((PORT + 100)) --show-interactive-dev-session=false > "$RUN/log" 2>&1 & echo $! > "$RUN/pid")
	for _ in $(seq 1 120); do curl -s -m 5 -o /dev/null "http://127.0.0.1:$PORT/login" && { echo "http://127.0.0.1:$PORT (any user, password: local)"; return 0; }; sleep 0.25; done
	tail -20 "$RUN/log" >&2; exit 1
}

case "${1:-}" in
	build)
		(cd "$APP" && NITRO_PRESET=cloudflare-module npm run build)
		rm -rf "$DATA/output"
		cp -R "$APP/.output" "$DATA/output"
		;;
	seed)
		NODE_PATH="$OLD/node_modules" "$OLD/node_modules/.bin/esbuild" "$DIR/seed/generate.ts" --bundle --platform=node --format=esm \
			--outfile="$DATA/generate.mjs" --log-level=error --alias:@="$(cd "$OLD" && pwd)/src" --loader:.svg=text --loader:.png=empty \
			--banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);"
		node "$DATA/generate.mjs" > "$DATA/generated.json"
		node "$DIR/seed/d1-seed.ts" "$DATA/generated.json" "$DATA/seed.sql"
		;;
	start)
		stop
		! curl -s -o /dev/null "http://127.0.0.1:$PORT/" || { echo "port $PORT is taken" >&2; exit 1; }
		rm -rf "$RUN"
		mkdir -p "$RUN"
		cp -R "$DATA/output" "$RUN/output"
		node "$DIR/configure.mjs" "$CONFIG" markless-port-atomic-crm-local atomic-crm-local 00000000-0000-4000-8000-000000000001
		node "$ROOT/deploy/spend-guard/guard.ts" prepare "$CONFIG"
		node "$DIR/tools/measure-entry.mjs" "$CONFIG"
		printf 'PORT_PASSWORD=local\n%s' "$([ "${E2E:-}" = 1 ] && printf 'ATOMIC_E2E=1\n')" > "$RUN/output/server/.dev.vars"
		(cd "$RUN" && node "$WRANGLER" d1 execute atomic-crm-local --local --config "$CONFIG" --persist-to "$RUN/state" --file "$DATA/seed.sql" --yes > "$RUN/seed.log" 2>&1) || { tail -20 "$RUN/seed.log" >&2; exit 1; }
		serve
		;;
	restart) stop; serve ;;   # the same copy and data in a new process
	stop) stop ;;
	*) echo "usage: $0 build|seed|start [n]|restart [n]|stop [n]" >&2; exit 1 ;;
esac
