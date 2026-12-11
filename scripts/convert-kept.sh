#!/usr/bin/env bash
# Converts the same routes twice, for an audit that compares the output: in <app> from the recordings it holds, and in a
# copy of <app> made beside it (<app>.kept) from <store>, a recordings store directory (moved in). The copy sits beside the
# app, not elsewhere, because an app's scripts find the repository relative to themselves (scripts/convert.sh: $APP/../..);
# a copy under $RUNNER_TEMP made them look for /home/runner/work/src/cli.ts (pipeline run 48630810829, every capture-audit job).
# Each side's .migrate is moved to <side>.state afterwards; prints the copy's path. RECORD_KEYS and the rest pass through.
#   convert-kept.sh <app> <store dir> <routes.txt> <log>
set -euo pipefail
app="${1:?app}" store="${2:?store dir}" routes="${3:?routes}" log="${4:?log}"
app="${app%/}"
kept="$app.kept"
rm -rf "$kept" "$kept.state" "$app.state"
mkdir -p "$kept" && (cd "$app" && tar --exclude=./node_modules --exclude=./.migrate/convert -cf - .) | tar -xf - -C "$kept"
mkdir -p "$kept/.migrate" && mv "$store" "$kept/.migrate/convert"
for side in "$app" "$kept"; do
	env LEDGER=off ONLY="$routes" bash "$side/scripts/convert.sh" >> "$log" 2>&1 || { tail -n 80 "$log" >&2; exit 1; }
	mv "$side/.migrate" "$side.state"
done
echo "$kept"
