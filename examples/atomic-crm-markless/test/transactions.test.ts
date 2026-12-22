// Two requests at once on one database: each write stands or falls on its own. On SQLite, one connection serves them all.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vite-plus/test';
import { db as shared } from '#db';
import { openDb, type Db } from '../server/db.ts';

let db: Db;
const TABLE = 'tx_check';
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const names = async () => (await db.all<{ name: string }>(`select name from ${TABLE} order by name`)).map((r) => r.name);

beforeAll(async () => {
	db = process.env.TEST_D1 ? shared() : openDb(process.env.TEST_DATABASE_URL ?? `file:${join(mkdtempSync(join(tmpdir(), 'atomic-tx-')), 'test.db')}`);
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

it('two that read a number and write the next one lose neither', async () => {
	await db.run(`insert into ${TABLE} (name) values (?)`, ['0']);
	let runs = 0;
	const next = () =>
		db.tx(async (tx) => {
			runs++;
			const row = await tx.get<{ name: string }>(`select name from ${TABLE}${tx.dialect === 'postgres' ? ' for update' : ''}`);
			await pause(5);
			await tx.run(`update ${TABLE} set name = ?`, [String(Number(row!.name) + 1)]);
		});
	await Promise.all([next(), next(), next()]);
	expect(await names()).toEqual(['3']);
	if (process.env.TEST_D1) expect(runs).toBeGreaterThan(3);
});

it('a write that breaks a rule undoes the ones before it', async () => {
	await db.exec(`create table if not exists ${TABLE}_strict (name text not null)`);
	await expect(
		db.tx(async (tx) => {
			await tx.run(`insert into ${TABLE} (name) values (?)`, ['first']);
			await tx.run(`insert into ${TABLE}_strict (name) values (?)`, [null]);
		}),
	).rejects.toThrow();
	expect(await names()).toEqual([]);
});

it.runIf(process.env.TEST_D1)('on D1, a read after a write is refused, not answered without it', async () => {
	await expect(
		db.tx(async (tx) => {
			await tx.run(`insert into ${TABLE} (name) values (?)`, ['unseen']);
			await tx.all(`select name from ${TABLE}`);
		}),
	).rejects.toThrow(/read after a write/);
	expect(await names()).toEqual([]);
});

it('twenty saves of twenty rows at once all land, as dropping a card on the board makes them', async () => {
	const rows = Array.from({ length: 20 }, (_, i) => `row ${i}`);
	for (const name of rows) await db.run(`insert into ${TABLE} (name) values (?)`, [name]);
	await Promise.all(rows.map((name) => db.tx(async (tx) => {
		const row = await tx.get<{ name: string }>(`select name from ${TABLE} where name = ?`, [name]);
		await pause(20);
		await tx.run(`update ${TABLE} set name = ? where name = ?`, [`${row!.name} moved`, name]);
	}, `${TABLE}.${name}`)));
	expect(await names()).toEqual(rows.map((name) => `${name} moved`).sort());
});

it('a save of one row is done again when that row, or everything, was written meanwhile', async () => {
	await db.run(`insert into ${TABLE} (name) values (?)`, ['0']);
	const next = (row?: string) => db.tx(async (tx) => {
		const found = await tx.get<{ name: string }>(`select name from ${TABLE}${tx.dialect === 'postgres' ? ' for update' : ''}`);
		await pause(5);
		await tx.run(`update ${TABLE} set name = ?`, [String(Number(found!.name) + 1)]);
	}, row);
	await Promise.all([next(`${TABLE}.a`), next(`${TABLE}.a`)]);
	expect(await names()).toEqual(['2']);
	await Promise.all([next(`${TABLE}.a`), next()]);
	expect(await names()).toEqual(['4']);
});
