// One database interface over two engines: Postgres (node-postgres, a pool) and SQLite (node:sqlite, one file).
// Every query is written once with `?` placeholders; Postgres gets them renumbered to `$1, $2, ...`.
// DATABASE_URL picks the engine: `postgres://...` or `file:/path/to.db` (`sqlite:` works too).
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

export type Dialect = 'postgres' | 'sqlite';
export type Row = Record<string, unknown>;
export type Param = string | number | boolean | null | Uint8Array;

export interface Db {
	readonly dialect: Dialect;
	all<T = Row>(sql: string, params?: readonly Param[]): Promise<T[]>;
	get<T = Row>(sql: string, params?: readonly Param[]): Promise<T | undefined>;
	run(sql: string, params?: readonly Param[]): Promise<{ changes: number }>;
	/** Runs `work` in one transaction: on Postgres on one pooled connection, on SQLite under BEGIN IMMEDIATE. */
	tx<T>(work: (db: Db) => Promise<T>): Promise<T>;
	exec(script: string): Promise<void>;
	close(): Promise<void>;
}

const numbered = (sql: string) => {
	let n = 0;
	// `?` outside quotes only; the app's SQL never puts `?` inside a literal.
	return sql.replace(/\?/g, () => `$${++n}`);
};

// bigint (int8) and numeric counts as numbers: ids and counts stay far below 2^53.
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));
// timestamptz and timestamp as ISO 8601 UTC text, the same text SQLite stores; date as `YYYY-MM-DD`.
pg.types.setTypeParser(1184, (v) => new Date(v).toISOString());
pg.types.setTypeParser(1114, (v) => new Date(`${v}Z`).toISOString());
pg.types.setTypeParser(1082, (v) => v);

class PgDb implements Db {
	readonly dialect = 'postgres' as const;
	private readonly client: pg.Pool | pg.PoolClient;
	constructor(client: pg.Pool | pg.PoolClient) {
		this.client = client;
	}
	async all<T>(sql: string, params: readonly Param[] = []) {
		return (await this.client.query(numbered(sql), params as unknown[])).rows as T[];
	}
	async get<T>(sql: string, params: readonly Param[] = []) {
		return (await this.all<T>(sql, params))[0];
	}
	async run(sql: string, params: readonly Param[] = []) {
		return { changes: (await this.client.query(numbered(sql), params as unknown[])).rowCount ?? 0 };
	}
	async exec(script: string) {
		await this.client.query(script);
	}
	async tx<T>(work: (db: Db) => Promise<T>): Promise<T> {
		if (!(this.client instanceof pg.Pool)) return work(this);
		const conn = await this.client.connect();
		try {
			await conn.query('BEGIN');
			const out = await work(new PgDb(conn));
			await conn.query('COMMIT');
			return out;
		} catch (error) {
			await conn.query('ROLLBACK').catch(() => {});
			throw error;
		} finally {
			conn.release();
		}
	}
	async close() {
		if (this.client instanceof pg.Pool) await this.client.end();
	}
}

class SqliteDb implements Db {
	readonly dialect = 'sqlite' as const;
	private chain: Promise<unknown> = Promise.resolve();
	private inTx = false;
	private readonly db: DatabaseSync;
	constructor(db: DatabaseSync) {
		this.db = db;
	}
	private bind(params: readonly Param[]) {
		return params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p)) as never[];
	}
	async all<T>(sql: string, params: readonly Param[] = []) {
		return this.db.prepare(sql).all(...this.bind(params)) as T[];
	}
	async get<T>(sql: string, params: readonly Param[] = []) {
		return this.db.prepare(sql).get(...this.bind(params)) as T | undefined;
	}
	async run(sql: string, params: readonly Param[] = []) {
		return { changes: Number(this.db.prepare(sql).run(...this.bind(params)).changes) };
	}
	async exec(script: string) {
		this.db.exec(script);
	}
	async tx<T>(work: (db: Db) => Promise<T>): Promise<T> {
		if (this.inTx) return work(this);
		// One writer at a time: transactions queue behind each other, as SQLite allows only one.
		const run = this.chain.then(async () => {
			this.db.exec('BEGIN IMMEDIATE');
			this.inTx = true;
			try {
				const out = await work(this);
				this.db.exec('COMMIT');
				return out;
			} catch (error) {
				this.db.exec('ROLLBACK');
				throw error;
			} finally {
				this.inTx = false;
			}
		});
		this.chain = run.catch(() => {});
		return run;
	}
	async close() {
		this.db.close();
	}
}

export function openDb(url: string): Db {
	if (/^postgres(ql)?:/.test(url)) return new PgDb(new pg.Pool({ connectionString: url, max: 10 }));
	const path = url.replace(/^(file|sqlite):(\/\/)?/, '');
	const db = new DatabaseSync(path);
	db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
	return new SqliteDb(db);
}

let shared: Db | undefined;

/** The app's database, from DATABASE_URL (default: SQLite file `data/atomic-crm.db`). */
export function db(): Db {
	shared ??= openDb(process.env.DATABASE_URL ?? 'file:data/atomic-crm.db');
	return shared;
}
