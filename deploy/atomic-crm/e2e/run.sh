#!/usr/bin/env bash
# Runs the original's seven Playwright specs, unchanged, against the port (on the database the port was started
# with: deploy/atomic-crm/local.sh new pg|sqlite, with ATOMIC_E2E=1). The specs are copied from the pinned commit
# into old/e2e-port/specs (inside the original's checkout, so they resolve its @playwright/test and
# @supabase/supabase-js), next to this folder's fixtures.ts, and each copy is checked against the pin's bytes.
#   deploy/atomic-crm/e2e/run.sh [playwright args...]
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OLD="$DIR/../old"
RUN="$OLD/e2e-port${PART:-}"   # PART: a name for a run beside another one
PIN=06572fa83cfc4b341a8d8830c7a4fcb6bf0a1f52
SPECS="adminAccountManagerFilter bulkContactTags createContactFromDeal globalSearch onboarding signup userAddingATask"
rm -rf "$RUN"
mkdir -p "$RUN/specs"
cp "$DIR/playwright.config.ts" "$RUN/playwright.config.ts"
cp "$DIR/fixtures.ts" "$RUN/specs/fixtures.ts"
for spec in $SPECS; do
	git -C "$OLD" show "$PIN:e2e/$spec.spec.ts" > "$RUN/specs/$spec.spec.ts"
	pinned=$(git -C "$OLD" rev-parse "$PIN:e2e/$spec.spec.ts")
	copied=$(git -C "$OLD" hash-object "$RUN/specs/$spec.spec.ts")
	[ "$pinned" = "$copied" ] || { echo "spec $spec differs from the pin" >&2; exit 1; }
done
echo "7 specs copied, each byte for byte the pin's"
cd "$RUN"
# signup.spec.ts signs up through supabase-js against VITE_SUPABASE_URL: the port answers GoTrue's /auth/v1/signup.
export VITE_SUPABASE_URL="${PLAYWRIGHT_BASE_URL:-http://127.0.0.1:47360}" VITE_SB_PUBLISHABLE_KEY=port-has-no-key
# The specs' own requests (fixtures, supabase-js) pass a guarded port's gate as its browser does.
[ -z "${GATE:-}" ] || export NODE_OPTIONS="--import $DIR/gate.mjs"
exec "$OLD/node_modules/.bin/playwright" test --config playwright.config.ts --retries=0 "$@"
