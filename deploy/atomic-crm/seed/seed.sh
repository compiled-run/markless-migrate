#!/usr/bin/env bash
# Builds the frozen seed of the Atomic CRM port (examples/atomic-crm-LOG.md, "Set-up"):
#   1. runs the original's demo generator once with a fixed faker seed and clock (generate.ts),
#   2. loads it into the original's local Supabase on an empty database (load-old.mjs),
#   3. dumps the rows to ~/.mm-pg/atomic-crm/seed.dump (public schema + auth.users/identities, data only).
# Needs the original's Supabase running (deploy/atomic-crm/old: npx supabase start). Resets that database.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OLD="$DIR/../old"
OUT="$HOME/.mm-pg/atomic-crm"
mkdir -p "$OUT"
NODE_PATH="$OLD/node_modules" "$OLD/node_modules/.bin/esbuild" "$DIR/generate.ts" --bundle --platform=node --format=esm \
	--outfile="$OUT/generate.mjs" --log-level=error --alias:@="$OLD/src" --loader:.svg=text --loader:.png=empty \
	--banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);"
node "$OUT/generate.mjs" > "$OUT/generated.json"
(cd "$OLD" && npx supabase db reset)
SUPABASE_SECRET_KEY="$(cd "$OLD" && npx supabase status -o json 2>/dev/null | node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(0)).SECRET_KEY)')" \
	node "$DIR/load-old.mjs" "$OUT/generated.json"
pg_dump "postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres" -Fc --data-only -t 'public.*' -t auth.users -t auth.identities \
	-f "$OUT/seed.dump"
echo "wrote $OUT/seed.dump"
