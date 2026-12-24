#!/usr/bin/env bash
# restore.sh old|new-sqlite|new-postgres: puts back the seed's rows a check deleted (a note, an image, the user), in the running
# app's own database; rows that are there stay as they are. Kody's sessions are filled up to 1000 again (sessions.*.sql). For check's --restore-old and --restore-new.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; DATA="${EPIC_DATA:-$HOME/.mm-pg/epic-stack}"
TABLES="User UserImage Password Connection Note NoteImage _RoleToUser"
# With their row ids: the note lists have no order of their own and show the rows as they are stored. A row whose id was taken
# meanwhile goes in at the end.
sqlite() {
	{
		echo ".timeout 5000"; echo "ATTACH '$DATA/seed.db' AS seed; BEGIN IMMEDIATE;"
		for t in $TABLES; do
			columns=$(sqlite3 "file:$DATA/seed.db?mode=ro" "SELECT group_concat('\"' || name || '\"', ', ') FROM pragma_table_info('$t')")
			echo "INSERT OR IGNORE INTO main.\"$t\" (rowid, $columns) SELECT rowid, $columns FROM seed.\"$t\";"
			echo "INSERT OR IGNORE INTO main.\"$t\" SELECT * FROM seed.\"$t\";"
		done
		echo "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000) INSERT INTO main.Session (id, expirationDate, createdAt, updatedAt, userId)
			SELECT 'kept-' || hex(randomblob(8)), 4102444800000, 1700000000000 + i, 1700000000000 + i, u.id FROM n JOIN main.User u ON u.username = 'kody'
			WHERE i <= 1000 - (SELECT count(*) FROM main.Session WHERE userId = u.id) AND EXISTS (SELECT 1 FROM main.sqlite_master WHERE name = 'kept_sessions');"
		echo "COMMIT;"
	} | sqlite3 -bail "$1"
}
case "${1:-}" in
	old) sqlite "${2:-$DIR/old/prisma/data.db}" ;;
	new-sqlite) sqlite "${2:-$DATA/new.db}" ;;
	new-postgres)
		{
			for t in $TABLES; do echo "INSERT INTO public.\"$t\" SELECT * FROM seed.\"$t\" ON CONFLICT DO NOTHING;"; done
			echo "INSERT INTO public.\"Session\" (id, \"expirationDate\", \"createdAt\", \"updatedAt\", \"userId\")
				SELECT 'kept-' || gen_random_uuid(), '2100-01-01', timestamp '2023-11-14' + i * interval '1 ms', timestamp '2023-11-14' + i * interval '1 ms', u.id
				FROM public.\"User\" u, generate_series(1, 1000 - (SELECT count(*) FROM public.\"Session\" s JOIN public.\"User\" k ON k.id = s.\"userId\" WHERE k.username = 'kody')) i
				WHERE u.username = 'kody' AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'kept_sessions');"
		} |
			/opt/homebrew/opt/postgresql@17/bin/psql -q -1 -v ON_ERROR_STOP=1 -h localhost -p 55442 -U postgres -d "${2:-epic_new}" ;;
	*) echo "usage: $0 old|new-sqlite|new-postgres [database]" >&2; exit 1 ;;
esac
