#!/usr/bin/env bash
# Fetches the old app, Excalidraw (MIT), at the commit this migration was made against and builds excalidraw-app offline (no Sentry, no tracking).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OLD="${MM_UPSTREAMS:-$HERE/../../../mm-upstreams}/excalidraw"
COMMIT=30a4c631a5e4ffc1c1f9dab6a54b6dca495bc676
if [ ! -d "$OLD/excalidraw-app" ]; then
	git clone --quiet --filter=blob:none --no-checkout https://github.com/excalidraw/excalidraw.git "$OLD"
	git -C "$OLD" checkout --quiet "$COMMIT"
	echo "$COMMIT" > "$OLD/UPSTREAM_COMMIT"
fi
(cd "$OLD" && pnpm install --frozen-lockfile && pnpm build:app:docker)
