// The third engine: SQLite as Cloudflare D1, through the Worker's binding `DB`. The same SQL as on node:sqlite.
// D1 has no BEGIN: only a batch of statements is one transaction. So a transaction here is optimistic. Its reads go to
// the database at once, its writes are kept and sent as one batch at the end, and the batch starts with a statement that
// fails when anything was written since the transaction began (`d1_version`, which every write moves on). It then fails
// as a whole and the work is done again: what commits is as if nothing else had run meanwhile.
// A transaction on one row alone says so (`row`), and counts on a line of its own: it is undone by a write to that row or
// by any write that names no row, not by those to other rows. Dropping a card saves a column of deals at once, each by itself.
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
const ATTEMPTS = 5;
/** Made with the schema (deploy/atomic-crm/seed/d1-seed.ts and the tests): the line '*', and one for each row written alone. */
export const D1_VERSION_DDL = "create table if not exists d1_version (scope text primary key, version integer not null);\ninsert or ignore into d1_version (scope, version) values ('*', 0);";
const MOVE_ON = "update d1_version set version = version + 1 where scope = '*'";
// Each puts a null, which the column refuses, unless the versions are still the ones read.
const MOVE_ALL_ON_FROM = "update d1_version set version = case when (select sum(version) from d1_version) = ? then version + 1 end where scope = '*'";
const ADD_ROW = 'insert or ignore into d1_version (scope, version) values (?, 0)';
const MOVE_ROW_ON_FROM = "update d1_version set version = case when version = ? and (select version from d1_version where scope = '*') = ? then version + 1 end where scope = ?";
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
	/** A row holds 2,000,000 bytes, its other columns with it. */
	readonly maxBlob = 1_990_000;
	readonly together = true;
	private readonly d1: D1Binding;
	/** The reads of this moment, on their way as one batch: each call to D1 is a trip over the network. */
	private waiting: { made: D1Statement; done: (result: D1Result) => void; failed: (error: unknown) => void }[] = [];
	constructor(d1: D1Binding) {
		this.d1 = d1;
	}
	private read(made: D1Statement): Promise<D1Result> {
		return new Promise((done, failed) => {
			if (this.waiting.push({ made, done, failed }) === 1) setTimeout(() => void this.send());
		});
	}
	private async send(): Promise<void> {
		const reads = this.waiting;
		this.waiting = [];
		try {
			if (reads.length === 1) return reads[0]!.done(await reads[0]!.made.all());
			const results = await this.d1.batch(reads.map((r) => r.made));
			reads.forEach((r, i) => r.done(results[i]!));
		} catch (error) {
			if (reads.length === 1) return reads[0]!.failed(error);
			// One that fails fails the batch: each answers for itself.
			for (const r of reads) r.made.all().then(r.done, r.failed);
		}
	}
	async all<T>(sql: string, params: readonly Param[] = []) {
		const made = statement(this.d1, sql, params);
		return rowsOf<T>(READS.test(sql) ? await this.read(made) : (await this.d1.batch([statement(this.d1, MOVE_ON), made]))[1]!);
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
	/** What a transaction must find unchanged when it ends: every line, or its row's and the '*'. */
	private async version(row?: string): Promise<{ own: number; all: number }> {
		const found = row
			? await this.get<{ own: number; all: number }>("select coalesce((select version from d1_version where scope = ?), 0) as own, (select version from d1_version where scope = '*') as \"all\"", [row])
			: await this.get<{ own: number; all: number }>('select 0 as own, sum(version) as "all" from d1_version');
		if (!found || found.all === null) throw new Error('d1_version is empty: the database was not made by deploy/atomic-crm/seed/d1-seed.ts');
		return { own: Number(found.own), all: Number(found.all) };
	}
	async tx<T>(work: (db: Db) => Promise<T>, row?: string): Promise<T> {
		for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
			// Those that met go on at different times.
			if (attempt > 1) await new Promise((done) => setTimeout(done, Math.random() * 30 * attempt));
			const version = await this.version(row);
			const tx = new D1Tx(this.d1);
			let out: T;
			try {
				out = await work(tx);
			} catch (error) {
				// Its reads may have fallen on both sides of someone's write: only an error found in one state is an answer.
				const now = await this.version(row);
				if (now.own !== version.own || now.all !== version.all) continue;
				throw error;
			}
			if (!tx.writes.length) return out;
			try {
				await this.d1.batch([...(row ? [statement(this.d1, ADD_ROW, [row]), statement(this.d1, MOVE_ROW_ON_FROM, [version.own, version.all, row])] : [statement(this.d1, MOVE_ALL_ON_FROM, [version.all])]), ...tx.writes]);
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
