#!/usr/bin/env bash
# Fetches the old app, ethanniser/NextFaster (MIT), at the commit this port is made against, and installs it. Its files are never edited.
# Its build reads the database (it lists collections and categories), so `local.sh old-build` builds it once the data is loaded.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMMIT=cc38b9983aa2b80f71c8a50e6440cca83deebc6e
if [ ! -d "$DIR/old/.git" ]; then
	git init --quiet "$DIR/old"
	git -C "$DIR/old" remote add origin https://github.com/ethanniser/NextFaster
fi
git -C "$DIR/old" fetch --quiet --depth 1 origin "$COMMIT" && git -C "$DIR/old" checkout --quiet "$COMMIT"
# --ignore-workspace: without it pnpm takes the old app for a part of this repository.
(cd "$DIR/old" && npx -y pnpm@9.12.0 install --frozen-lockfile --ignore-workspace)
(cd "$DIR" && npm install --no-audit --no-fund)
