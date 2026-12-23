#!/usr/bin/env bash
# Puts a Markless checkout's own build into the port, to check it with fixes that are not released yet:
#   deploy/epic-stack/markless-fixes.sh <markless checkout> [app]     (`npm ci` in the app goes back to the published packages)
# The app's package.json stays on the published version. The checkout has to be the same version, or its packages would not fit the lockfile.
set -euo pipefail
MK="$(cd "$1" && pwd)"
APP="$(cd "${2:-$(dirname "${BASH_SOURCE[0]}")/../../examples/epic-stack-markless}" && pwd)"
# A folder of its own for every run: files of an earlier build would be copied along.
mkdir -p "$HOME/.mm-pg/epic-stack/markless-packed"
OUT="$(mktemp -d "$HOME/.mm-pg/epic-stack/markless-packed/$(date +%m%d-%H%M).XXXX")"
wanted=$(node -p "require('$APP/package.json').dependencies['@markless/core']")
(cd "$MK" && HEAVY_MAX_WAIT=0 ~/.claude/bin/heavy pnpm run build > "$HOME/.mm-pg/epic-stack/markless-build.log" 2>&1) || { echo "build failed: ~/.mm-pg/epic-stack/markless-build.log" >&2; exit 1; }
for p in bundler compiler core router runtime serializer web; do
	has=$(node -p "require('$MK/packages/$p/package.json').version")
	[ "$has" = "$wanted" ] || { echo "$p is $has, the port wants $wanted" >&2; exit 1; }
	(cd "$MK/packages/$p" && pnpm pack --pack-destination "$OUT" > /dev/null)
	mkdir -p "$OUT/$p"
	tar -xzf "$OUT/markless-$p-$has.tgz" -C "$OUT/$p"
	# By content: every packed file has the same date, so one that changed but kept its length would be left as it was.
	rsync -a --checksum --delete "$OUT/$p/package/" "$APP/node_modules/@markless/$p/"
	diff -rq "$OUT/$p/package" "$APP/node_modules/@markless/$p" || { echo "$p in the app is not the packed build" >&2; exit 1; }
done
git -C "$MK" log --format='%h %s' "v$wanted..HEAD" | tee "$APP/node_modules/@markless/FIXES"
# local.sh builds the port again when a source is newer than its build; it does not look into node_modules.
touch "$APP/package.json"
