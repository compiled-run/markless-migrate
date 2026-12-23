#!/usr/bin/env bash
# Packs Markless into examples/nextfaster-markless/vendor (gitignored): deploy/nextfaster/pack-markless.sh <a Markless checkout>
# The port was made and measured on origin/integration/ready at 9ed31dbe8. The checkout must have its packages installed.
set -euo pipefail
FROM="$(cd "${1:?give the folder of a Markless checkout}" && pwd)"
TO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../examples/nextfaster-markless" && pwd)/vendor"
mkdir -p "$TO"
echo "Markless $(git -C "$FROM" rev-parse --short=9 HEAD)"
(cd "$FROM" && pnpm run build)
for name in analyzer bundler compiler core router runtime serializer typescript-plugin web; do
	(cd "$FROM/packages/$name" && pnpm pack --pack-destination "$TO" > /dev/null)
done
ls "$TO"
