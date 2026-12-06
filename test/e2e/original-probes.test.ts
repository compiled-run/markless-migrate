// The widget probes read their old half from the original's dataset and drive the new side alone: the stage's rows and verdicts
// are those a check observing the old side live finds, a defect on the new side is still found, and a dataset produced without
// the probes table leaves the stage observed live.
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { chromium } from 'playwright';
import { defaultEnv, LAUNCH } from '../../src/check/browser.ts';
import { judgeProbes, probesRequest, type ProbesRow } from '../../src/check/probes-compare.ts';
import { observeProbes, probesAsked } from '../../src/check/probes.ts';
import { recordedJourneys } from '../../src/check/route-judge.ts';
import type { StateReading } from '../../src/check/state-probe.ts';
import { originalConditions, runCheck, writesAllowed } from '../../src/check/run.ts';
import { VIEWPORTS, type Failure, type RouteResult } from '../../src/check/types.ts';
import { readLock } from '../../src/data/original/lock.ts';
import { observeOriginal, writeObserved } from '../../src/data/original/produce.ts';
import { openOriginal, originalJourneys, originalProbes } from '../../src/data/original/read.ts';
import { commitDataset, DatasetWriter } from '../../src/data/original/store.ts';
import { isSwitched } from '../../src/switch/state.ts';

const servers: Server[] = [];
after(() => {
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

/** Documents a browser asked each server for, by path. */
const opened = new Map<string, string[]>();

function serve(pages: Record<string, string>): Promise<string> {
	const seen: string[] = [];
	const server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		if (req.headers['sec-fetch-dest'] === 'document') seen.push(path);
		const body = pages[path];
		if (body === undefined) return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(body);
	});
	servers.push(server);
	return new Promise((done) =>
		server.listen(0, '127.0.0.1', () => {
			const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
			opened.set(origin, seen);
			done(origin);
		}),
	);
}

// A toggle and a menu button; `escapeCloses: false` is the seeded defect: Escape leaves the menu open.
const widgets = (escapeCloses: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Widgets</title>
<style>body{font:16px sans-serif;margin:40px} [role=menu]{border:1px solid #888;padding:4px;width:160px} [role=menuitem]{padding:4px} [role=menuitem]:focus{background:#def;outline:none} button:focus-visible{outline:2px solid #36c}</style></head>
<body><main><h1>Widgets</h1>
<button id="bold" aria-pressed="false">Bold</button>
<div><button id="opts" aria-haspopup="menu" aria-expanded="false" aria-controls="menu">Options</button>
<div id="menu" role="menu" aria-label="Options" hidden><div role="menuitem" tabindex="-1">Copy</div><div role="menuitem" tabindex="-1">Paste</div><div role="menuitem" tabindex="-1">Rename</div></div></div>
<p>Text after the widgets.</p></main>
<script>
const bold = document.getElementById('bold');
bold.addEventListener('click', () => bold.setAttribute('aria-pressed', bold.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'));
const opts = document.getElementById('opts');
const menu = document.getElementById('menu');
const items = [...menu.querySelectorAll('[role=menuitem]')];
const open = () => { menu.hidden = false; opts.setAttribute('aria-expanded', 'true'); items[0].focus(); };
const close = (back) => { menu.hidden = true; opts.setAttribute('aria-expanded', 'false'); if (back) opts.focus(); };
opts.addEventListener('click', () => (menu.hidden ? open() : close(true)));
menu.addEventListener('keydown', (e) => {
	const at = items.indexOf(document.activeElement);
	if (e.key === 'ArrowDown') { items[(at + 1) % items.length].focus(); e.preventDefault(); }
	else if (e.key === 'ArrowUp') { items[(at + items.length - 1) % items.length].focus(); e.preventDefault(); }
	else if (e.key === 'Escape') { if (${escapeCloses}) close(true); }
	else if (e.key === 'Tab') close(false);
	else if (e.key.length === 1) { const hit = items.find((i) => i.textContent.toLowerCase().startsWith(e.key.toLowerCase())); if (hit) hit.focus(); }
});
items.forEach((i) => i.addEventListener('click', () => close(true)));
document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target !== opts) close(false); });
</script></body></html>`;

const ROUTE = '/widgets';
const BUG = '/widgets-bug';
const OLD = { [ROUTE]: widgets(true), [BUG]: widgets(true) };
const NEW = { [ROUTE]: widgets(true), [BUG]: widgets(false) };

const timed = /\d+(\.\d+)? ?(ms|s)\b/g;
const normalized = (failures: readonly Failure[]) => failures.filter((f) => !f.accepted).map((f) => `${f.route} | ${f.check} | ${f.expected} | ${f.actual.replace(timed, '#')}`).sort();
/** The stage's row without the times it took: each sequence's, and each state reading's own read time. */
const untimed = (states: readonly StateReading[] | undefined) => states?.map(({ ms: _, ...state }) => state);
const rowOf = (row: ProbesRow) => ({
	listed: row.listed,
	borrowed: row.borrowed,
	items: row.items
		.map(({ read, ...item }) => ({ ...item, read: 'ms' in read ? { ...read, ms: 0, oldStates: untimed(read.oldStates), newStates: untimed(read.newStates), againStates: untimed(read.againStates) } : read }))
		.sort((a, b) => a.phase.localeCompare(b.phase) || a.queue - b.queue),
});
const probesOf = (r: RouteResult) => r.probes?.controls.map(({ ms: _, ...c }) => c);

test("the probes' old half read from the original's dataset gives the rows and verdicts a check observing it live gives", { timeout: 1_800_000 }, async (t) => {
	const [oldOrigin, newOrigin] = await Promise.all([serve(OLD), serve(NEW)]);
	const viewports = [VIEWPORTS[0]!];
	const viewport = viewports[0]!;
	const routes = [ROUTE, BUG];
	const dir = await mkdtemp(join(tmpdir(), 'original-probes-'));
	const bare = await mkdtemp(join(tmpdir(), 'original-probes-bare-'));
	const browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
	try {
		const options = { oldOrigin, newOrigin, viewports };
		const conditions = originalConditions(options);
		const env = defaultEnv(oldOrigin, { sendWrites: writesAllowed(options) });
		const writer = new DatasetWriter(dir, { site: 'fixture', originalId: '0'.repeat(64), conditions, versions: (await readLock()).producers, routes, runner: 'test' });
		for (const route of routes) await writeObserved(writer, route, await observeOriginal(browser, env, route, { viewports, explore: { serves: (path) => isSwitched([route], path) } }));
		await writer.close();
		await commitDataset(dir);
		const original = await openOriginal(dir);
		assert.ok(original.holds('probes'));

		// The stage itself: the same row from the stored old half as from the old side observed live.
		const journeys = originalJourneys(original, ROUTE);
		const { notify, prefixes = [] } = probesRequest(recordedJourneys(journeys.explored, journeys.oldRisky), journeys.explored.elements);
		const sides = { old: env, new: defaultEnv(newOrigin, { sendWrites: writesAllowed(options) }) };
		const stored = originalProbes(original, ROUTE, viewport.name, probesAsked(notify, prefixes, sides.old));
		assert.ok(stored, 'the dataset holds the probes asked what the check asks');
		assert.ok(stored.scan.found.some((c) => c.name === 'Options') && stored.scan.found.some((c) => c.name === 'Bold'), JSON.stringify(stored.scan.found.map((c) => c.name)));
		let at = Date.now();
		const live = await observeProbes(browser, sides, ROUTE, viewport, notify, { shared: new Map() }, prefixes);
		const liveMs = Date.now() - at;
		at = Date.now();
		const read = await observeProbes(browser, sides, ROUTE, viewport, notify, { shared: new Map() }, prefixes, stored);
		t.diagnostic(`the probe stage took ${liveMs} ms with the old side live, ${Date.now() - at} ms with it read from the dataset`);
		assert.ok(live.items.length >= 3, `${live.items.length} sequences driven`);
		assert.deepEqual(rowOf(read), rowOf(live), "the stage's row");
		assert.deepEqual(judgeProbes(ROUTE, read).failures, judgeProbes(ROUTE, live).failures, "the stage's verdicts");

		// The whole check, with and without the dataset.
		const check = (route: string, given?: Awaited<ReturnType<typeof openOriginal>>) => runCheck({ ...options, routes: [route], browser, probes: {}, ...(given ? { original: given } : {}) }).then((r) => r.routes[0]!);
		const withoutDataset = await check(ROUTE);
		let before = opened.get(oldOrigin)!.length;
		const withDataset = await check(ROUTE, original);
		const oldWith = opened.get(oldOrigin)!.slice(before).filter((p) => p === ROUTE).length;
		assert.deepEqual(probesOf(withDataset), probesOf(withoutDataset), 'the controls probed and how');
		assert.deepEqual(normalized(withDataset.failures), normalized(withoutDataset.failures), 'the verdicts');

		// A defect on the new side is still found with the old half stored.
		const bugLive = await check(BUG);
		const bugStored = await check(BUG, original);
		const escape = (r: RouteResult) => normalized(r.failures).filter((f) => f.includes('Options') && f.includes('Escape'));
		assert.ok(escape(bugLive).length, `live: ${normalized(bugLive.failures).join('\n')}`);
		assert.deepEqual(escape(bugStored), escape(bugLive), `stored: ${normalized(bugStored.failures).join('\n')}`);

		// A dataset produced before the probes table: the stage is observed live, as without a dataset, and nothing is refused.
		await cp(dir, bare, { recursive: true });
		const manifest = JSON.parse(await readFile(join(bare, 'manifest.json'), 'utf8')) as { tables: Record<string, unknown> };
		delete manifest.tables.probes;
		await writeFile(join(bare, 'manifest.json'), JSON.stringify(manifest));
		const older = await openOriginal(bare);
		assert.equal(older.holds('probes'), false);
		assert.equal(originalProbes(older, ROUTE, viewport.name, probesAsked(notify, prefixes, sides.old)), undefined);
		before = opened.get(oldOrigin)!.length;
		const withOlder = await check(ROUTE, older);
		const oldOlder = opened.get(oldOrigin)!.slice(before).filter((p) => p === ROUTE).length;
		assert.equal(withOlder.infrastructure, undefined, 'the route is checked');
		assert.deepEqual(probesOf(withOlder), probesOf(withoutDataset), 'the controls probed and how');
		assert.deepEqual(normalized(withOlder.failures), normalized(withoutDataset.failures), 'the verdicts');
		// The old scan loads the route twice and every sequence once more: observed live, the old route is opened that much more often.
		assert.ok(oldOlder >= oldWith + 2 + live.items.length, `the old route opened ${oldOlder} times without the probes table, ${oldWith} with it`);
	} finally {
		await browser.close();
		await Promise.all([dir, bare].map((d) => rm(d, { recursive: true, force: true })));
	}
});
