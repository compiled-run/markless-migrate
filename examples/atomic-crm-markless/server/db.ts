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
	/** The most bytes a row's blob may have, where the engine sets a limit. */
	readonly maxBlob?: number;
	/** Reads made at the same moment go to the database as one call (D1): then it pays to ask for all that may be needed. */
	readonly together?: boolean;
	all<T = Row>(sql: string, params?: readonly Param[]): Promise<T[]>;
	get<T = Row>(sql: string, params?: readonly Param[]): Promise<T | undefined>;
	run(sql: string, params?: readonly Param[]): Promise<void>;
	/** The ids of the next `count` rows of a table, for rows written with them: the database gives none of them again. */
	nextIds(table: string, count: number): Promise<number[]>;
	/**
	 * Runs `work` in one transaction: on Postgres on one pooled connection, on SQLite under BEGIN IMMEDIATE, on D1
	 * (db-d1.ts) as one batch at the end. So `work` reads all it needs first and then writes, and may run more than once.
	 * `row` names the one row (`deals.5`) that `work` is all about, for D1 to let writes to other rows go on beside it.
	 */
	tx<T>(work: (db: Db) => Promise<T>, row?: string): Promise<T>;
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
		await this.client.query(numbered(sql), params as unknown[]);
	}
	async nextIds(table: string, count: number) {
		return (await this.all<{ id: number }>(`select nextval(pg_get_serial_sequence('"${table}"', 'id')) as id from generate_series(1, ${count})`)).map((row) => Number(row.id));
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

/** One SQLite connection's statements, run at once. What a transaction works with: a transaction inside it is part of it. */
class SqliteDirect implements Db {
	readonly dialect = 'sqlite' as const;
	protected readonly db: DatabaseSync;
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
		this.db.prepare(sql).run(...this.bind(params));
	}
	async nextIds(table: string, count: number) {
		const last = await this.get<{ n: number }>(`select max(coalesce((select seq from sqlite_sequence where name = ?), 0), coalesce((select max(id) from "${table}"), 0)) as n`, [table]);
		return Array.from({ length: count }, (_, i) => Number(last!.n) + 1 + i);
	}
	async exec(script: string) {
		this.db.exec(script);
	}
	async tx<T>(work: (db: Db) => Promise<T>): Promise<T> {
		return work(this);
	}
	async close() {
		this.db.close();
	}
}

/**
 * The app's SQLite. Every request shares its one connection, so whatever is written while a transaction is open would be
 * part of it, and be undone with it: writes and transactions queue, each after the one before. Work inside a
 * transaction must use the `db` it is given; a write on the outer one would wait for the transaction it is in.
 */
class SqliteDb extends SqliteDirect {
	private last: Promise<unknown> = Promise.resolve();
	private queued<T>(work: () => Promise<T>): Promise<T> {
		const turn = this.last.then(work);
		this.last = turn.catch(() => {});
		return turn;
	}
	override async all<T>(sql: string, params: readonly Param[] = []) {
		return READS.test(sql) ? super.all<T>(sql, params) : this.queued(() => super.all<T>(sql, params));
	}
	override async get<T>(sql: string, params: readonly Param[] = []) {
		return READS.test(sql) ? super.get<T>(sql, params) : this.queued(() => super.get<T>(sql, params));
	}
	override async run(sql: string, params: readonly Param[] = []) {
		return this.queued(() => super.run(sql, params));
	}
	override async exec(script: string) {
		return this.queued(() => super.exec(script));
	}
	override async tx<T>(work: (db: Db) => Promise<T>): Promise<T> {
		return this.queued(async () => {
			this.db.exec('BEGIN IMMEDIATE');
			try {
				const out = await work(new SqliteDirect(this.db));
				this.db.exec('COMMIT');
				return out;
			} catch (error) {
				this.db.exec('ROLLBACK');
				throw error;
			}
		});
	}
}
const READS = /^\s*(select|with|pragma)\b/i;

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
