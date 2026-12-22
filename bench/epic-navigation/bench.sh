#!/usr/bin/env bash
# bench.sh [smoke|provisional|full] [flags of run.mjs]: builds what is missing, measures, writes results/<profile>.md. One command, nothing else needed
# but git, openssl and Node 24.11 or newer. Stop it with Ctrl-C and run it again to go on where it stopped.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
profile="${1:-full}"; shift || true
out="$profile"; for flag in "$@"; do case "$flag" in --out=*) out="${flag#--out=}" ;; esac; done
[ -d node_modules/playwright ] || npm ci --no-audit --no-fund
npx playwright install chromium webkit firefox
node setup.mjs
node interactive.mjs run.mjs "$profile" "$@"
node report.mjs "$out"
