// The third engine: SQLite as Cloudflare D1, through the Worker's binding `DB`. The same SQL as on node:sqlite.
// D1 has no BEGIN: only a batch of statements is one transaction. So a transaction here is optimistic. Its reads go to
// the database at once, its writes are kept and sent as one batch at the end, and the batch starts with a statement that
// fails when anything was written since the transaction began (`d1_version`, which every write moves on). It then fails
// as a whole and the work is done again: what commits is as if nothing else had run meanwhile.
// A read after a write of the same transaction would not see that write, so it is refused (`tx` in db.ts says the same).
import type { Db, Param, Row } from './db.ts';

interface D1Result {
	readonly results: unknown[];
	readonly meta: { readonly changes?: number };
}
interface D1Statement {
	bind(...params: unknown[]): D1Statement;
	all(): Promise<D1Result>;
}
export interface D1Binding {
	prepare(sql: string): D1Statement;
	batch(statements: D1Statement[]): Promise<D1Result[]>;
}

const READS = /^\s*(select|with|pragma)\b/i;
const ATTEMPTS = 6;
/** Made with the schema (deploy/atomic-crm/d1-seed.ts and the tests): one row, moved on by every write. */
export const D1_VERSION_DDL = 'create table if not exists d1_version (id integer primary key check (id = 1), version integer not null);\ninsert or ignore into d1_version (id, version) values (1, 0);';
const MOVE_ON = 'update d1_version set version = version + 1 where id = 1';
/** Null, which the column refuses, unless the version is still the one read. */
const MOVE_ON_FROM = 'update d1_version set version = case when version = ? then version + 1 end where id = 1';
const moved = (error: unknown) => /NOT NULL constraint failed: d1_version\.version/.test(String((error as Error)?.message));

const statement = (d1: D1Binding, sql: string, params: readonly Param[] = []) => {
	const made = d1.prepare(sql);
	return params.length ? made.bind(...params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p))) : made;
};
/** D1 answers a blob as an array of numbers. */
const rowsOf = <T>(result: D1Result): T[] =>
	(result.results as Row[]).map((row) => {
		for (const [name, value] of Object.entries(row)) if (Array.isArray(value)) row[name] = Uint8Array.from(value as number[]);
		return row as T;
	});

async function nextIds(db: Db, table: string, count: number): Promise<number[]> {
	const last = await db.get<{ n: number }>(`select max(coalesce((select seq from sqlite_sequence where name = ?), 0), coalesce((select max(id) from "${table}"), 0)) as n`, [table]);
	return Array.from({ length: count }, (_, i) => Number(last!.n) + 1 + i);
}

class D1Tx implements Db {
	readonly dialect = 'sqlite' as const;
	readonly writes: D1Statement[] = [];
	private readonly d1: D1Binding;
	constructor(d1: D1Binding) {
		this.d1 = d1;
	}
	async all<T>(sql: string, params: readonly Param[] = []) {
		if (!READS.test(sql)) throw new Error(`a write in a D1 transaction answers no rows: ${sql}`);
		if (this.writes.length) throw new Error(`a read after a write in a D1 transaction would not see it: ${sql}`);
		return rowsOf<T>(await statement(this.d1, sql, params).all());
	}
	async get<T>(sql: string, params: readonly Param[] = []) {
		return (await this.all<T>(sql, params))[0];
	}
	async run(sql: string, params: readonly Param[] = []) {
		this.writes.push(statement(this.d1, sql, params));
	}
	nextIds(table: string, count: number) {
		return nextIds(this, table, count);
	}
	async tx<T>(work: (db: Db) => Promise<T>): Promise<T> {
		return work(this);
	}
	async exec(): Promise<void> {
		throw new Error('no scripts in a D1 transaction');
	}
	async close() {}
}

export class D1Db implements Db {
	readonly dialect = 'sqlite' as const;
	private readonly d1: D1Binding;
	constructor(d1: D1Binding) {
		this.d1 = d1;
	}
	async all<T>(sql: string, params: readonly Param[] = []) {
		const made = statement(this.d1, sql, params);
		return rowsOf<T>(READS.test(sql) ? await made.all() : (await this.d1.batch([statement(this.d1, MOVE_ON), made]))[1]!);
	}
	async get<T>(sql: string, params: readonly Param[] = []) {
		return (await this.all<T>(sql, params))[0];
	}
	async run(sql: string, params: readonly Param[] = []) {
		await this.all(sql, params);
	}
	nextIds(table: string, count: number) {
		return nextIds(this, table, count);
	}
	private async version(): Promise<number> {
		const row = await this.get<{ version: number }>('select version from d1_version where id = 1');
		if (!row) throw new Error('d1_version is empty: the database was not made by deploy/atomic-crm/d1-seed.ts');
		return Number(row.version);
	}
	async tx<T>(work: (db: Db) => Promise<T>): Promise<T> {
		for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
			const version = await this.version();
			const tx = new D1Tx(this.d1);
			let out: T;
			try {
				out = await work(tx);
			} catch (error) {
				// Its reads may have fallen on both sides of someone's write: only an error found in one state is an answer.
				if ((await this.version()) !== version) continue;
				throw error;
			}
			if (!tx.writes.length) return out;
			try {
				await this.d1.batch([statement(this.d1, MOVE_ON_FROM, [version]), ...tx.writes]);
				return out;
			} catch (error) {
				if (!moved(error)) throw error;
			}
		}
		throw Object.assign(new Error('The database is busy, try again'), { status: 503 });
	}
	async exec(script: string) {
		const statements = script.split(/;\s*(?:\n|$)/).filter((s) => s.trim());
		await this.d1.batch(statements.map((s) => this.d1.prepare(s)));
	}
	async close() {}
}
