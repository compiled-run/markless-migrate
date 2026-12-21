// One Prisma client per database (see prisma/sqlite and prisma/postgres): DATABASE_URL picks it.
// `file:` is SQLite, as the original ships; `postgres://` or `postgresql://` is Postgres.
import { PrismaClient as PostgresClient } from '@epic-port/prisma-postgres';
import { PrismaClient as SqliteClient } from '@epic-port/prisma-sqlite';

const url = process.env.DATABASE_URL ?? '';
export const isPostgres = /^postgres(ql)?:/.test(url);

declare global {
	var __epicPrisma: SqliteClient | undefined;
}

// Both clients come from the same models, so they share one shape; the SQLite client's types stand for both.
export const prisma: SqliteClient = (globalThis.__epicPrisma ??= isPostgres
	? (new PostgresClient() as unknown as SqliteClient)
	: new SqliteClient());
