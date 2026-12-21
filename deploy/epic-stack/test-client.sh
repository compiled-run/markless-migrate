#!/usr/bin/env bash
# The original's Playwright fixtures write to the database with the original's own Prisma client. To run those specs
# against the new app on Postgres, that client must be generated from the Postgres copy of the schema; this switches
# it (deploy/epic-stack/old/node_modules/.prisma/client, a build output, not a source file) between the two:
#   deploy/epic-stack/test-client.sh postgres   # before the Postgres run
#   deploy/epic-stack/test-client.sh sqlite     # after it: back to the original's own (with its TypedSQL)
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OLD="$DIR/old"
case "${1:-}" in
	postgres)
		# The copy sits in the original's node_modules so that prisma resolves its own installed packages from it.
		TMP="$OLD/node_modules/.epic-stack-postgres-schema"
		mkdir -p "$TMP"
		sed -e 's#^  output   = .*#  output   = "'"$OLD"'/node_modules/.prisma/client"#' \
			"$DIR/../../examples/epic-stack-markless/prisma/postgres/schema.prisma" > "$TMP/schema.prisma"
		(cd "$OLD" && DATABASE_URL=postgres://x npx prisma generate --schema "$TMP/schema.prisma")
		rm "$TMP/schema.prisma" && rmdir "$TMP"
		;;
	sqlite) (cd "$OLD" && npx prisma generate --sql) ;;
	*) echo "usage: $0 postgres|sqlite" >&2; exit 1 ;;
esac
