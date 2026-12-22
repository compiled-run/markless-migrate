import type { DatabaseSync } from 'node:sqlite';
import type { Pool } from 'pg';

/** One database, Postgres or SQLite, asked in the SQL both read: `$1` marks a value. */
export interface Database {
	readonly kind: 'postgres' | 'sqlite';
	all<Row>(sql: string, values?: readonly (string | number)[]): Promise<Row[]>;
	close(): Promise<void>;
}

async function open(url: string): Promise<Database> {
	if (url.startsWith('file:')) {
		const { DatabaseSync } = await import('node:sqlite');
		const db: DatabaseSync = new DatabaseSync(url.slice('file:'.length));
		db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON');
		const prepared = new Map<string, ReturnType<DatabaseSync['prepare']>>();
		return {
			kind: 'sqlite',
			async all<Row>(sql: string, values: readonly (string | number)[] = []) {
				let statement = prepared.get(sql);
				// Lists of different lengths make different statements, so only the fixed ones are kept.
				if (!statement) {
					statement = db.prepare(sql.replace(/\$(\d+)/g, '?$1'));
					if (prepared.size < 100) prepared.set(sql, statement);
				}
				return statement.all(...values) as Row[];
			},
			async close() {
				db.close();
			},
		};
	}
	const { default: pg } = await import('pg');
	const pool: Pool = new pg.Pool({ connectionString: url, max: 10 });
	return {
		kind: 'postgres',
		async all<Row>(sql: string, values: readonly (string | number)[] = []) {
			return (await pool.query(sql, [...values])).rows as Row[];
		},
		close: () => pool.end(),
	};
}

const held = globalThis as { shopDatabase?: Promise<Database> };

export function database(): Promise<Database> {
	const url = process.env.DATABASE_URL;
	if (!url) throw new Error('DATABASE_URL is not set: postgres://… or file:…');
	return (held.shopDatabase ??= open(url));
}
