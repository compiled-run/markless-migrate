// Two requests at once on one database: each write stands or falls on its own. On SQLite, one connection serves them all.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vite-plus/test';
import { openDb, type Db } from '../server/db.ts';

let db: Db;
const TABLE = 'tx_check';
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const names = async () => (await db.all<{ name: string }>(`select name from ${TABLE} order by name`)).map((r) => r.name);

beforeAll(async () => {
	db = openDb(process.env.TEST_DATABASE_URL ?? `file:${join(mkdtempSync(join(tmpdir(), 'atomic-tx-')), 'test.db')}`);
	await db.exec(`create table if not exists ${TABLE} (name text)`);
});
beforeEach(async () => void (await db.run(`delete from ${TABLE}`)));
afterAll(() => db.close());

const failing = () =>
	db.tx(async (tx) => {
		await tx.run(`insert into ${TABLE} (name) values (?)`, ['failed']);
		await pause(40);
		throw new Error('this one fails');
	});

it('a transaction that fails does not undo one made meanwhile', async () => {
	const first = failing().catch((e: Error) => e.message);
	await pause(10);
	await db.tx(async (tx) => void (await tx.run(`insert into ${TABLE} (name) values (?)`, ['kept'])));
	expect(await first).toBe('this one fails');
	expect(await names()).toEqual(['kept']);
});

it('nor a single write made meanwhile', async () => {
	const first = failing().catch((e: Error) => e.message);
	await pause(10);
	await db.run(`insert into ${TABLE} (name) values (?)`, ['kept']);
	await first;
	expect(await names()).toEqual(['kept']);
});

it('a transaction inside another belongs to it', async () => {
	await db.tx(async (tx) => {
		await tx.run(`insert into ${TABLE} (name) values (?)`, ['outer']);
		await tx.tx(async (inner) => void (await inner.run(`insert into ${TABLE} (name) values (?)`, ['inner'])));
		throw new Error('undo both');
	}).catch(() => {});
	expect(await names()).toEqual([]);
});
