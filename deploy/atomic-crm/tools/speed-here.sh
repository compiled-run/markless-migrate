#!/usr/bin/env bash
# speed.mjs's figures on this machine, taken before and after every commit: its page changes, and with `all` everything it
# does, with no outside host asked (tools/browser.mjs). deploy/atomic-crm/tools/speed-here.sh [origin] [all]
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HERE="$DIR/.speed-here.mjs"
trap 'rm -f "$HERE"' EXIT
sed "s#^const { chromium } = .*#import { launch } from './browser.mjs'; const chromium = { launch };#; s#^\t\tawait go(page, 'Deals');#\t\tif (process.env.PAGES) throw new Error('page changes only');\n&#; s#for (const path of \['/', '/contacts', '/deals'\])#for (const path of process.env.PAGES ? [] : ['/', '/contacts', '/deals'])#" "$DIR/../speed.mjs" > "$HERE"
[ "${2:-}" = all ] || export PAGES=1
for _ in 1 2 3; do node "$HERE" "${1:-http://127.0.0.1:47360}" 2>&1 | grep -E 'ms  |requests|STOPPED' | grep -v 'page changes only' || true; done
