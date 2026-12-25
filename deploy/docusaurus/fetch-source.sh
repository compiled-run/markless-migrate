#!/usr/bin/env bash
# Fetches what the port's importer reads into <dir>/docusaurus: facebook/docusaurus at the commit this migration was made against, its
# packages built, and the website's own build from the release fetch-old.sh takes. Pass the same <dir> to build.ts as MM_UPSTREAMS.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMMIT=7b6826b8476167008640cfb71105b9bb6c4f99f9
SRC="${1:?usage: fetch-source.sh <dir>}/docusaurus"
[ -d "$SRC/.git" ] || git init --quiet "$SRC"
git -C "$SRC" fetch --quiet --depth 1 https://github.com/facebook/docusaurus.git "$COMMIT"
git -C "$SRC" checkout --quiet "$COMMIT"
(cd "$SRC" && npx --yes pnpm@12.3.4 install --frozen-lockfile)
"$DIR/fetch-old.sh"
rm -rf "$SRC/website/build" && cp -R "$DIR/old/static" "$SRC/website/build"
