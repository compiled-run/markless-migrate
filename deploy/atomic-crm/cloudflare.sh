#!/usr/bin/env bash
# The Atomic CRM port on the owner's Cloudflare account, as a private preview behind the spend guard (deploy/spend-guard):
#   deploy/atomic-crm/cloudflare.sh deploy [--dry-run]    build, D1 with the made-up data, password, upload; prints the address
#   deploy/atomic-crm/cloudflare.sh down [--dry-run]      deletes the Worker and its D1 database
# A dry run makes no call to Cloudflare and reads no token: it checks the build and the configuration here and prints the rest.
# Needs SPEND_GUARD_API_TOKEN and SPEND_GUARD_ACCOUNT_ID (the guard refuses the deploy when it cannot read the spend, or at
# $20). wrangler uses the same token (Workers Scripts: Edit, D1: Edit, Account Analytics: Read), or CLOUDFLARE_API_TOKEN.
#   RATE=600    requests a minute one visitor may make, in place of the guard's 120 (a page view makes about 7)
#   BUILT=1     uploads the Cloudflare build already in the app's .output
# Every deploy puts the made-up data back as it was: what was typed into the preview is lost.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"
APP="$ROOT/examples/atomic-crm-markless"
NAME=markless-port-atomic-crm
DATABASE=markless-port-atomic-crm
GUARD="$ROOT/deploy/spend-guard/guard.ts"
WRANGLER="$ROOT/node_modules/wrangler/wrangler-dist/cli.js"
export WRANGLER_SEND_METRICS=false
COMMAND="${1:-}"
DRY=""
[ "${2:-}" != --dry-run ] || DRY=1
case "$COMMAND:${2:-}" in deploy:|deploy:--dry-run|down:|down:--dry-run) ;; *) echo "usage: $0 deploy|down [--dry-run]" >&2; exit 1 ;; esac
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

fail() { echo "$1" >&2; exit 1; }
wrangler() { (cd "$WORK" && node --no-warnings "$WRANGLER" "$@"); }
if [ -n "$DRY" ]; then
	# Nothing below may reach an account, whatever this shell or this machine is signed in to.
	unset SPEND_GUARD_API_TOKEN SPEND_GUARD_ACCOUNT_ID CLOUDFLARE_API_TOKEN CLOUDFLARE_API_KEY CLOUDFLARE_EMAIL CLOUDFLARE_ACCOUNT_ID
else
	[ -n "${SPEND_GUARD_API_TOKEN:-}" ] && [ -n "${SPEND_GUARD_ACCOUNT_ID:-}" ] || fail "SPEND_GUARD_API_TOKEN and SPEND_GUARD_ACCOUNT_ID are not set: the guard cannot read the spend, nothing done"
	export CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN:-$SPEND_GUARD_API_TOKEN}" CLOUDFLARE_ACCOUNT_ID="$SPEND_GUARD_ACCOUNT_ID"
fi
would() { echo "would: $*"; }
database_id() { wrangler d1 list --json | node -e 'const all = JSON.parse(require("fs").readFileSync(0, "utf8")); process.stdout.write(all.find((d) => d.name === process.argv[1])?.uuid ?? "")' "$DATABASE"; }

if [ "$COMMAND" = down ]; then
	if [ -n "$DRY" ]; then
		would "ask for the name $NAME to be typed"
		would "wrangler delete --name $NAME --force        (the Worker, its address and its password)"
		would "wrangler d1 delete $DATABASE -y        (the made-up data)"
		echo "dry run: nothing was touched"
		exit 0
	fi
	read -r -p "Deletes the Worker $NAME and the D1 database $DATABASE. Type the name to go on: " typed
	[ "$typed" = "$NAME" ] || fail "nothing deleted"
	wrangler delete --name "$NAME" --force || echo "the Worker was not deleted (is it there?); going on to the database" >&2
	if [ -n "$(database_id)" ]; then wrangler d1 delete "$DATABASE" -y; else echo "no database named $DATABASE"; fi
	echo "Down. Its line in deploy/spend-guard/ports.json stays: what it cost in the last 31 days still counts."
	exit 0
fi

# 1. The guard, before anything is built or made.
if [ -n "$DRY" ]; then would "node deploy/spend-guard/guard.ts check        (stops here at \$20, or when the spend cannot be read)"
else node "$GUARD" check || fail "spend guard: deploy refused, nothing done"; fi

# 2. The password, from whoever runs this. It goes up with the code: no version is ever live without one.
if [ -n "$DRY" ]; then would "ask for a password for the preview, twice"
else
	read -r -s -p "Password for the preview (12 characters or more): " password; echo
	[ "${#password}" -ge 12 ] || fail "too short, nothing done"
	read -r -s -p "Again: " again; echo
	[ "$password" = "$again" ] || fail "not the same, nothing done"
	(umask 077 && P="$password" node -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify({ PORT_PASSWORD: process.env.P })); require("fs").writeFileSync(process.argv[2], `user = ${JSON.stringify("any:" + process.env.P)}\n`)' "$WORK/secrets.json" "$WORK/curl.conf")
fi

# 3. The build and the made-up data, from the original's generator alone (seed/d1-seed.ts).
if [ "${BUILT:-}" != 1 ]; then
	echo "building (about a minute)"
	(cd "$APP" && NITRO_PRESET=cloudflare-module npm run build > "$WORK/build.log" 2>&1) || { tail -30 "$WORK/build.log" >&2; exit 1; }
fi
grep -q '"nodejs_compat"' "$APP/.output/server/wrangler.json" 2>/dev/null && ! grep -rqE 'node:sqlite' "$APP/.output/server" || fail "$APP/.output is not the Cloudflare build: run without BUILT=1"
[ -d "$DIR/old/node_modules" ] || "$DIR/fetch-old.sh"
DATA="$WORK/data" "$DIR/cloudflare-local.sh" seed
cp -R "$APP/.output" "$WORK/output"
CONFIG="$WORK/output/server/wrangler.json"
# What wrangler refuses it refuses here, before anything exists in the account: a rehearsal on a copy, with no call made.
cp -R "$WORK/output" "$WORK/rehearsal"
RATE="${RATE:-}" node "$DIR/configure.mjs" "$WORK/rehearsal/server/wrangler.json" "$NAME" "$DATABASE" 00000000-0000-4000-8000-000000000001
node --no-warnings "$GUARD" prepare "$WORK/rehearsal/server/wrangler.json" > /dev/null
wrangler deploy --dry-run --outdir "$WORK/bundle" --config "$WORK/rehearsal/server/wrangler.json" > "$WORK/rehearsal.log" 2>&1 || { tail -30 "$WORK/rehearsal.log" >&2; exit 1; }
grep -E 'Total Upload|env\.' "$WORK/rehearsal.log" || true

# 4. The database.
if [ -n "$DRY" ]; then
	ID=00000000-0000-4000-8000-000000000001
	would "wrangler d1 create $DATABASE        (unless it is there)"
else
	ID="$(database_id)"
	[ -n "$ID" ] || { wrangler d1 create "$DATABASE" > /dev/null; ID="$(database_id)"; }
	[ -n "$ID" ] || fail "no D1 database named $DATABASE after creating it"
fi

# 5. The configuration: D1, then the guard's limits, gate and noindex; the names go on the list `enforce` takes down.
RATE="${RATE:-}" node "$DIR/configure.mjs" "$CONFIG" "$NAME" "$DATABASE" "$ID"
node --no-warnings "$GUARD" prepare "$CONFIG"
if [ -n "$DRY" ]; then would "node deploy/spend-guard/guard.ts register        (the database's id into deploy/spend-guard/ports.json)"
else node --no-warnings "$GUARD" register "$CONFIG"; fi

# 6. The data, then the Worker with its password.
if [ -n "$DRY" ]; then
	would "wrangler d1 execute $DATABASE --remote --file seed.sql --yes        ($(wc -c < "$WORK/data/seed.sql" | tr -d ' ') bytes of made-up data)"
	would "wrangler deploy --secrets-file <the password>"
	would "check the address: 401 without the password, the login page with it, noindex on both; print it"
	echo "dry run: nothing was touched"
	exit 0
fi
wrangler d1 execute "$DATABASE" --remote --config "$CONFIG" --file "$WORK/data/seed.sql" --yes > "$WORK/seed.log" 2>&1 || { tail -20 "$WORK/seed.log" >&2; exit 1; }
wrangler deploy --config "$CONFIG" --secrets-file "$WORK/secrets.json" 2>&1 | tee "$WORK/deploy.log"
URL="$(grep -oE "https://$NAME\.[a-z0-9-]+\.workers\.dev" "$WORK/deploy.log" | head -1)"
[ -n "$URL" ] || fail "uploaded, but no address in wrangler's answer: take it down with $0 down"

# 7. A new workers.dev name answers 404 for a few seconds.
code=""
for _ in $(seq 1 60); do code="$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$URL/login")"; [ "$code" = 401 ] && break; sleep 1; done
[ "$code" = 401 ] || fail "$URL/login answers $code without the password, not 401: take it down with $0 down"
curl -s -m 20 -K "$WORK/curl.conf" -D "$WORK/headers" -o "$WORK/login.html" "$URL/login"
grep -qi '^x-robots-tag: noindex' "$WORK/headers" || fail "$URL carries no noindex: take it down with $0 down"
grep -q 'Sign in' "$WORK/login.html" || fail "$URL/login shows no login page with the password ($(head -1 "$WORK/headers" | tr -d '\r')): take it down with $0 down"
echo
echo "Live: $URL        (any user name, the password just set)"
echo "Sign in as janedoe@atomic.dev, password atomic-crm-demo."
echo "How fast it is, in half a minute: node deploy/atomic-crm/speed.mjs $URL"
echo "Take it down: deploy/atomic-crm/cloudflare.sh down"
git -C "$ROOT" diff --quiet -- deploy/spend-guard/ports.json || echo "COMMIT deploy/spend-guard/ports.json and get it to main: the hourly take-down at \$40 reads it there, and does not see this Worker's database until then."
