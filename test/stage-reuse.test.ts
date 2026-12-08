import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { Producers } from '../src/data/rows.ts';
import { stageFlags } from '../src/check/run.ts';
import { reusing, routeBase, RouteStageStore, type StageReuseOptions } from '../src/check/stage-reuse.ts';
import type { RouteResult } from '../src/check/types.ts';

const dirs: string[] = [];
after(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));
const fresh = async () => {
	const dir = await mkdtemp(join(tmpdir(), 'stage-reuse-'));
	dirs.push(dir);
	return dir;
};

const ok = { route: '/a', ok: true, dimensions: {}, failures: [], weight: { old: {}, new: {} }, visualDiffs: [], shots: [] } as unknown as RouteResult;
const code = (changed: Record<string, string> = {}) => new Map(['wall', 'walls', 'load', 'journeys', 'menus', 'locate'].map((s) => [s, changed[s] ?? `${s}-v1`]));

/** Producers that count their calls; the load returns `loaded` with a picture. */
function producers(calls: string[], loaded = 'one'): Producers {
	const make = (stage: string, value: unknown) => async (request: unknown) => {
		calls.push(stage);
		return typeof value === 'function' ? (value as (r: unknown) => unknown)(request) : value;
	};
	return {
		wall: make('wall', {}),
		walls: make('walls', {}),
		load: make('load', { olds: [{ pages: {}, tag: loaded, shot: Buffer.from(`png ${loaded}`) }], next: { pages: {} }, loads: [] }),
		journeys: make('journeys', { explored: { journeys: [1, 2] } }),
		menus: make('menus', (request: { n?: number }) => ({ menus: [request?.n ?? 0] })),
		locate: make('locate', { patches: [] }),
	} as unknown as Producers;
}

/** One route's check as the judge asks: the wall, the load, then the later stages, and its rows kept if it ran to its end. */
async function check(options: StageReuseOptions, calls: string[], { loaded = 'one', menu = 1, result = ok } = {}) {
	const store = new RouteStageStore(options, routeBase(options, '/a', { flags: 1 })!);
	const adopted: unknown[] = [];
	const o = reusing(producers(calls, loaded), store, async (value) => void adopted.push(value)) as unknown as Record<string, (r: unknown) => Promise<unknown>>;
	const values = [await o.wall!({}), await o.load!({ light: false }), await o.journeys!({}), await o.menus!({ n: menu }), await o.locate!({ failures: [] }), await o.walls!({})];
	await store.commit(result);
	return { values, adopted, tally: store.tally };
}

test('a second check of an unchanged route answers every kept stage from its row, the same values, and adopts the kept load', async () => {
	const options = { dir: await fresh(), code: code(), served: new Map([['/a', 'served-1']]) };
	const first: string[] = [];
	const one = await check(options, first);
	assert.deepEqual(first, ['wall', 'load', 'journeys', 'menus', 'locate', 'walls']);
	const second: string[] = [];
	const two = await check(options, second);
	assert.deepEqual(second, ['wall', 'locate', 'walls'], 'only what each check meets itself is observed again');
	assert.deepEqual(two.values, one.values);
	assert.ok(Buffer.isBuffer((two.values[1] as { olds: { shot: Buffer }[] }).olds[0]!.shot), 'bytes come back as bytes');
	assert.equal(two.adopted.length, 1);
	assert.deepEqual(two.tally, { reused: ['load', 'journeys', 'menus'], observed: [] });
});

test("a change to one stage's code observes that stage again, and no other", async () => {
	const options = { dir: await fresh(), code: code(), served: new Map([['/a', 'served-1']]) };
	await check(options, []);
	const calls: string[] = [];
	await check({ ...options, code: code({ menus: 'menus-v2' }) }, calls);
	assert.deepEqual(calls.filter((s) => !['wall', 'locate', 'walls'].includes(s)), ['menus']);
});

test('a load observed again with another result observes every later stage again: they read its captures', async () => {
	const options = { dir: await fresh(), code: code(), served: new Map([['/a', 'served-1']]) };
	await check(options, []);
	const calls: string[] = [];
	await check({ ...options, code: code({ load: 'load-v2' }) }, calls, { loaded: 'two' });
	assert.deepEqual(calls.filter((s) => !['wall', 'locate', 'walls'].includes(s)), ['load', 'journeys', 'menus']);
});

test('another request from the judge, another served state or other flags is another row', async () => {
	const options = { dir: await fresh(), code: code(), served: new Map([['/a', 'served-1']]) };
	await check(options, []);
	const asked: string[] = [];
	await check(options, asked, { menu: 2 });
	assert.deepEqual(asked.filter((s) => s === 'menus'), ['menus']);
	const served: string[] = [];
	await check({ ...options, served: new Map([['/a', 'served-2']]) }, served);
	assert.deepEqual(served, ['wall', 'load', 'journeys', 'menus', 'locate', 'walls']);
	assert.notEqual(routeBase(options, '/a', { flags: 1 }), routeBase(options, '/a', { flags: 2 }));
	assert.equal(routeBase(options, '/b', { flags: 1 }), undefined, 'a route with no served state keeps no rows');
});

test('rows of a check cut short (a deadline, the network, a bot wall) or of one stage only are never kept', async () => {
	for (const result of [{ ...ok, infrastructure: { message: 'timeout' } }, { ...ok, blocked: { message: 'wall' } }, { ...ok, only: 'probes' }] as RouteResult[]) {
		const options = { dir: await fresh(), code: code(), served: new Map([['/a', 'served-1']]) };
		await check(options, [], { result });
		assert.deepEqual((await readdir(options.dir).catch(() => [])).filter((f) => f.endsWith('.json')), []);
	}
});

test('a stage whose producer threw keeps no row', async () => {
	const options = { dir: await fresh(), code: code(), served: new Map([['/a', 'served-1']]) };
	const store = new RouteStageStore(options, routeBase(options, '/a', {})!);
	const o = reusing({ ...producers([]), menus: async () => Promise.reject(new Error('no menu')) } as unknown as Producers, store, async () => {}) as unknown as Record<string, (r: unknown) => Promise<unknown>>;
	await o.load!({ light: false });
	await assert.rejects(o.menus!({ n: 1 }), /no menu/);
	assert.equal(await store.commit(ok), 1, 'the load alone');
});

test('the flags of a route leave out the run bookkeeping and the route list, and keep every other option', () => {
	const base = { oldOrigin: 'http://o', newOrigin: 'http://n', routes: ['/a'] };
	const flags = (extra: Record<string, unknown>) => JSON.stringify(stageFlags({ ...base, ...extra } as never, { owners: [] }, undefined, false));
	assert.equal(flags({ routes: ['/a', '/b'], concurrency: 4, onRoute: () => {}, audit: { seed: 'x', whole: new Map(), stages: new Set(), checked: () => {} } }), flags({}), 'the audit picks other routes each run');
	assert.notEqual(flags({ viewports: [{ name: 'phone', width: 390, height: 844 }] }), flags({}));
	assert.notEqual(flags({ someLaterOption: true }), flags({}), 'an option nobody listed counts');
	assert.notEqual(JSON.stringify(stageFlags(base as never, { owners: [['nav', '/']] }, undefined, false)), flags({}), "the run's layout owners count");
	assert.notEqual(JSON.stringify(stageFlags(base as never, { owners: [] }, undefined, true)), flags({}), "a template group's lighter member is checked otherwise");
});

test("a route's rows are read only while every server answer its pages read is answered the same, and the answers are kept with them", async () => {
	const options = { dir: await fresh(), code: code(), served: new Map([['/a', 'served-1']]) };
	const base = routeBase(options, '/a', {})!;
	let now = '200 one';
	const answer = async () => now;
	const first = new RouteStageStore(options, base, undefined, answer);
	const o = reusing(producers([]), first, async () => {}) as unknown as Record<string, (r: unknown) => Promise<unknown>>;
	await o.load!({ light: false });
	await first.commit(ok, new Map([['/api/search?q=a', '200 one']]));
	const read = async () => {
		const calls: string[] = [];
		const store = new RouteStageStore(options, base, undefined, answer);
		await (reusing(producers(calls), store, async () => {}) as unknown as Record<string, (r: unknown) => Promise<unknown>>).load!({ light: false });
		return calls;
	};
	assert.deepEqual(await read(), []);
	now = '200 two';
	assert.deepEqual(await read(), ['load'], 'the server answers otherwise now');
	assert.deepEqual(await (async () => {
		const calls: string[] = [];
		const store = new RouteStageStore(options, base);
		await (reusing(producers(calls), store, async () => {}) as unknown as Record<string, (r: unknown) => Promise<unknown>>).load!({ light: false });
		return calls;
	})(), ['load'], 'with no way to ask the server, rows kept with answers are not read');
});
