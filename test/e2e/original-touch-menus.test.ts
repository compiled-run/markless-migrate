// The touch and menus stages read OLD's half from the original's dataset: a check with the dataset holds the same touch and
// menus rows, and reaches the same verdicts, as a check observing OLD live, opening the route on OLD only for the rounds of
// OLD then NEW in turn where the first taps differ; a port that answers a mouse but not a finger, or ships a dead menu item,
// is still red; a dataset without the two tables observes them live.
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { defaultEnv, LAUNCH } from '../../src/check/browser.ts';
import { originalConditions, runCheck, writesAllowed } from '../../src/check/run.ts';
import type { TouchRow } from '../../src/check/touch-compare.ts';
import type { Failure } from '../../src/check/types.ts';
import { VIEWPORTS } from '../../src/check/types.ts';
import type { Json } from '../../src/data/codec.ts';
import type { Manifest } from '../../src/data/original/dataset.ts';
import { readLock } from '../../src/data/original/lock.ts';
import { observeOriginal, writeObserved } from '../../src/data/original/produce.ts';
import { openOriginal } from '../../src/data/original/read.ts';
import { commitDataset, DatasetWriter, type Dataset } from '../../src/data/original/store.ts';
import type { Observations } from '../../src/data/observations.ts';
import type { Row } from '../../src/data/rows.ts';
import { isSwitched } from '../../src/switch/state.ts';

// A details button, and an actions menu of two items; `bug` puts back a port's defects: the button ignores a finger, and Archive does nothing.
const page = (bug: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Order</title></head><body><main><h1>Order</h1>
<button id="details" aria-expanded="false">Details</button><p id="more" hidden>Shipping takes two days.</p>
<button id="opener" aria-haspopup="menu" aria-expanded="false" aria-controls="menu">Actions</button>
<div role="menu" id="menu" hidden><button role="menuitem" id="archive">Archive</button><button role="menuitem" id="star">Star</button></div>
<p id="status"></p></main>
<script>
const $ = (id) => document.getElementById(id);
let pointer = 'mouse';
addEventListener('pointerdown', (e) => { pointer = e.pointerType; }, true);
$('details').addEventListener('click', () => { if (${bug} && pointer === 'touch') return; $('more').hidden = !$('more').hidden; $('details').setAttribute('aria-expanded', String(!$('more').hidden)); });
const close = () => { $('menu').hidden = true; $('opener').setAttribute('aria-expanded', 'false'); };
$('opener').addEventListener('click', () => { $('menu').hidden = !$('menu').hidden; $('opener').setAttribute('aria-expanded', String(!$('menu').hidden)); });
$('archive').addEventListener('click', () => { if (${bug}) return; $('status').textContent = 'Archived'; close(); });
$('star').addEventListener('click', () => { $('status').textContent = 'Starred'; close(); });
</script></body></html>`;

const servers: Server[] = [];
after(() => {
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

/** Each page a browser opened on a server: its path and whether a phone's user agent opened it (the checker's own HTTP requests are not a browser's). */
const requests = new Map<string, { path: string; phone: boolean }[]>();

function serve(pages: Record<string, string>): Promise<string> {
	const seen: { path: string; phone: boolean }[] = [];
	const server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		const agent = req.headers['user-agent'] ?? '';
		if (req.headers['sec-fetch-dest'] === 'document') seen.push({ path, phone: agent.includes('iPhone') || agent.includes('Pixel 7') });
		const body = pages[path];
		if (body === undefined) return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(body);
	});
	servers.push(server);
	return new Promise((done) =>
		server.listen(0, '127.0.0.1', () => {
			const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
			requests.set(origin, seen);
			done(origin);
		}),
	);
}

/** A check's rows kept in memory, as `check --observations` would write them. */
function rowsOf(): { observations: Observations; stage: (stage: string) => unknown[] } {
	const rows: Row[] = [];
	const observations: Observations = {
		header: async () => {},
		event: async () => {},
		row: (row) => row as unknown as Json,
		route: async (_, kept) => void rows.push(...(kept as unknown as Row[])),
		failed: async (reason) => assert.fail(reason),
	};
	return { observations, stage: (stage) => rows.filter((r) => r.stage === stage).map((r) => r.value ?? r.error) };
}

// A tap's evidence carries when the finger landed, when the page was read and each event's ms after the landing: clock fields,
// left out as the other stages' rows leave out their times. Everything else of the evidence is compared.
const untimed = (rows: unknown): unknown => JSON.parse(JSON.stringify(rows, (key, v: { readonly events: readonly string[] } | undefined) => (key === 'evidence' && v ? { ...v, at: 0, read: 0, events: v.events.map((e) => e.split(' ').filter((w) => !w.startsWith('+')).join(' ')) } : v)));
const verdicts = (failures: readonly Failure[]) => failures.filter((f) => !f.accepted).map((f) => `${f.route} | ${f.viewport ?? ''} | ${f.check} | ${f.expected} | ${f.actual.replace(/\d+(\.\d+)? ?(ms|s)\b/g, '#')}`).sort();

test("a check reading the touch and menus stages' old half from the dataset holds the rows and verdicts a live check holds", { timeout: 1_200_000 }, async () => {
	const [oldOrigin, newOrigin] = await Promise.all([serve({ '/order': page(false), '/order-bug': page(false) }), serve({ '/order': page(false), '/order-bug': page(true) })]);
	const routes = ['/order', '/order-bug'];
	const dir = await mkdtemp(join(tmpdir(), 'original-touch-menus-'));
	const without = await mkdtemp(join(tmpdir(), 'original-touch-menus-without-'));
	const browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
	const phone = await webkit.launch();
	try {
		const options = { oldOrigin, newOrigin, touch: {} };
		const env = defaultEnv(oldOrigin, { sendWrites: writesAllowed(options) });
		const writer = new DatasetWriter(dir, { site: 'fixture', originalId: '0'.repeat(64), conditions: originalConditions(options), versions: (await readLock()).producers, routes, runner: 'test' });
		for (const route of routes) await writeObserved(writer, route, await observeOriginal(browser, env, route, { viewports: VIEWPORTS, explore: { serves: (path) => isSwitched([route], path) }, webkit: phone }));
		await writer.close();
		await commitDataset(dir);
		const original = await openOriginal(dir);
		assert.ok(original.holds('touch') && original.holds('menus'));
		// The same dataset as one produced before the two tables existed.
		await cp(dir, without, { recursive: true });
		const manifest = JSON.parse(await readFile(join(without, 'manifest.json'), 'utf8')) as Manifest;
		const tables = { ...manifest.tables } as Partial<Manifest['tables']>;
		for (const t of ['touch', 'menus'] as const) delete tables[t];
		await writeFile(join(without, 'manifest.json'), JSON.stringify({ ...manifest, tables }));
		const older = await openOriginal(without);
		assert.ok(!older.holds('touch') && !older.holds('menus'));

		const check = async (route: string, dataset?: Dataset) => {
			const rows = rowsOf();
			const before = requests.get(oldOrigin)!.length;
			const result = (await runCheck({ ...options, routes: [route], browser, observations: rows.observations, ...(dataset ? { original: dataset } : {}) })).routes[0]!;
			const old = requests.get(oldOrigin)!.slice(before);
			return { result, touch: rows.stage('touch'), menus: rows.stage('menus'), old: { route: old.filter((r) => r.path === route).length, phone: old.filter((r) => r.phone).length } };
		};
		for (const route of routes) {
			const live = await check(route);
			const stored = await check(route, original);
			assert.equal(live.touch.length, 1, `${route}: the live check tapped`);
			assert.equal(live.menus.length, 1, `${route}: the live check opened menus`);
			assert.ok(live.old.phone > 0 && live.old.route > 0, `${route}: the live check opened the route on OLD`);
			assert.deepEqual(untimed(stored.touch), untimed(live.touch), `${route}: the same touch row, times aside`);
			assert.deepEqual(stored.menus, live.menus, `${route}: the same menus row`);
			assert.deepEqual(verdicts(stored.result.failures), verdicts(live.result.failures), `${route}: the same verdicts`);
			assert.deepEqual(stored.result.menus, live.result.menus, `${route}: the same menus summary`);
			// The rounds compare both sides under the same load, so OLD is opened for them, on a phone, once a round, and for nothing else.
			const rounds = (stored.touch as TouchRow[]).flatMap((row) => row.profiles.flatMap((p) => p.controls.map((c) => c.news?.length ?? 0))).reduce((a, b) => a + b, 0);
			assert.equal(rounds > 0, route === '/order-bug', `${route}: rounds are taken where the first taps differ, and only there`);
			assert.deepEqual(stored.old, { route: rounds, phone: rounds }, `${route}: with the dataset, OLD is opened only for the rounds in turn, not for the first taps, menus or anything else of the route`);
			if (route === '/order-bug') {
				const found = verdicts(stored.result.failures);
				assert.ok(found.some((f) => f.includes('tap button "Details" on an iPhone (WebKit)')) && found.some((f) => f.includes('tap button "Details" on an Android phone (Chromium)')), found.join('\n'));
				assert.ok(found.some((f) => f.includes('button "Actions" at desktop, then click menuitem "Archive"')), found.join('\n'));
				assert.ok(found.some((f) => f.includes('button "Actions" at mobile, then tap menuitem "Archive"')), found.join('\n'));
			} else assert.deepEqual(verdicts(stored.result.failures), [], `${route}: the port matches`);
			// A dataset without the touch and menus tables: the two stages observe OLD live, as without a dataset, to the same rows.
			if (route === '/order') {
				const live2 = await check(route, older);
				assert.ok(live2.old.phone > 0 && live2.old.route > 0, 'without the tables, OLD is tapped and its menus opened live');
				assert.deepEqual(untimed(live2.touch), untimed(live.touch));
				assert.deepEqual(live2.menus, live.menus);
				assert.deepEqual(verdicts(live2.result.failures), verdicts(live.result.failures));
			}
		}
	} finally {
		await phone.close();
		await browser.close();
		await Promise.all([dir, without].map((d) => rm(d, { recursive: true, force: true })));
	}
});
