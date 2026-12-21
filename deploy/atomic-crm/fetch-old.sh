#!/usr/bin/env bash
# Fetches the old app, marmelab/atomic-crm (MIT), at the commit this migration was made against, installs it and builds the
# front end with its runtime config pointing at the local Supabase (.env.development). Supabase itself runs in Docker:
# `npx supabase start` in deploy/atomic-crm/old (see examples/atomic-crm-LOG.md).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMMIT=06572fa83cfc4b341a8d8830c7a4fcb6bf0a1f52
if [ ! -d "$DIR/old/.git" ]; then
	git init --quiet "$DIR/old"
	git -C "$DIR/old" remote add origin https://github.com/marmelab/atomic-crm.git
fi
git -C "$DIR/old" fetch --quiet --depth 1 origin "$COMMIT" && git -C "$DIR/old" checkout --quiet "$COMMIT"
echo "$COMMIT" > "$DIR/old/UPSTREAM_COMMIT"
(cd "$DIR/old" && npm ci --no-audit --no-fund && npm run build && node --env-file=.env.development scripts/renderRuntimeConfig.ts dist/config.js)
