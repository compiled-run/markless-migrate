#!/usr/bin/env bash
# Fetches the old app, epicweb-dev/epic-stack (MIT), at the commit this migration was made against, installs it and builds it
# (its own `setup` script without the browser install: the migrations make an empty prisma/data.db, which TypedSQL reads).
# Seeding is not done here: the seed draws random data (faker), so it is run once and the database file kept (see examples/epic-stack-LOG.md).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
COMMIT=1b0bf39785545136971523622891b27db2654850
if [ ! -d "$DIR/old/.git" ]; then
	git init --quiet "$DIR/old"
	git -C "$DIR/old" remote add origin https://github.com/epicweb-dev/epic-stack.git
fi
git -C "$DIR/old" fetch --quiet --depth 1 origin "$COMMIT" && git -C "$DIR/old" checkout --quiet "$COMMIT"
echo "$COMMIT" > "$DIR/old/UPSTREAM_COMMIT"
[ -f "$DIR/old/.env" ] || cp "$DIR/old/.env.example" "$DIR/old/.env"
(cd "$DIR/old" && npm ci --no-audit --no-fund && npx prisma migrate deploy && npx prisma generate --sql && npm run build)
