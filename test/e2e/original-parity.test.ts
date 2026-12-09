// Control parity reading the original's half from its dataset makes the row a live check makes: the same trials, the same
// second pairs, the same verdicts, with no page of the original opened. A defect seeded on the port is still found.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, webkit, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../../src/check/browser.ts';
import { observeControlParity, observeOldParity, paritySettings, type ControlParityOptions } from '../../src/check/control-parity.ts';
import { judgeControlParity, type ParityRow, type Use } from '../../src/check/control-parity-compare.ts';
import { originalConditions } from '../../src/check/run.ts';
import { VIEWPORTS } from '../../src/check/types.ts';
import { readLock } from '../../src/data/original/lock.ts';
import { writeParity } from '../../src/data/original/produce.ts';
import { openOriginal, originalParity } from '../../src/data/original/read.ts';
import { commitDataset, DatasetWriter } from '../../src/data/original/store.ts';

const page = (body: string, script = '', style = '') => `<!doctype html><html lang="en"><head><title>Parity</title><style>body { margin: 0; font: 16px/1.5 sans-serif } header { height: 60px; display: flex; gap: 8px; align-items: center; padding: 0 16px } main { padding: 16px } [role=menu] { position: absolute; background: white; border: 1px solid #888; padding: 4px; width: 160px } [role=menu][hidden] { display: none } ${style}</style></head><body><header><a href="/elsewhere">Home</a></header><main><h1>Parity</h1>${body}</main><script>${script}</script></body></html>`;

// A menu button whose menu opens `gap` px under it, a toggle and a field: a pop-up, a plain control and an input.
const body = `<div id="box"><button id="trigger" aria-haspopup="menu" aria-expanded="false">Options</button></div><div role="menu" id="menu" hidden><div role="menuitem" tabindex="-1">Copy</div><div role="menuitem" tabindex="-1">Paste</div></div><button aria-pressed="false" id="bold">Bold</button><input aria-label="Name">`;
const script = (gap: string) => `
const t = document.getElementById('trigger'), m = document.getElementById('menu'), b = document.getElementById('bold');
const show = (open) => { m.hidden = !open; t.setAttribute('aria-expanded', String(open)); if (open) { const r = t.getBoundingClientRect(); m.style.left = r.left + scrollX + 'px'; m.style.top = r.bottom + scrollY + (${gap}) + 'px'; m.querySelector('[role=menuitem]').focus(); } else t.focus(); };
t.addEventListener('click', () => show(m.hidden));
b.addEventListener('click', () => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !m.hidden) show(false); });`;
const ORIGINAL = page(body, script('4'));
// The defect: a layer over the trigger's right part (a click there lands elsewhere), and the menu lower at 1440 px.
const PORT_BUG = page(`${body}<div id="cover" style="position: absolute; z-index: 5"></div>`, `${script('innerWidth >= 1400 ? 16 : 4')} const r = t.getBoundingClientRect(), c = document.getElementById('cover'); Object.assign(c.style, { left: r.left + r.width * 0.6 + 'px', top: r.top + scrollY + 'px', width: r.width * 0.4 + 'px', height: r.height + 'px' });`);

const servers: Server[] = [];
/** Pages each server served, by origin. */
const served = new Map<string, string[]>();
function serve(pages: Record<string, string>): Promise<string> {
	const seen: string[] = [];
	const server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		seen.push(path);
		const html = pages[path];
		return html ? res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' }).end(html) : res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>404</title>');
	});
	servers.push(server);
	return new Promise((done) =>
		server.listen(0, '127.0.0.1', () => {
			const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
			served.set(origin, seen);
			done(origin);
		}),
	);
}

let browser: Browser;
let webkitBrowser: Browser;
let oldOrigin: string, sameOrigin: string, bugOrigin: string;
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
	// As a check with --control-webkit launches it, and the producer.
	webkitBrowser = await webkit.launch();
	[oldOrigin, sameOrigin, bugOrigin] = await Promise.all([serve({ '/menu': ORIGINAL }), serve({ '/menu': ORIGINAL }), serve({ '/menu': PORT_BUG })]);
});
after(async () => {
	await browser?.close();
	await webkitBrowser?.close();
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

// Fewer widths and uses than a site's check, so the test is short; filmed, so the filmed uses and their second runs are read
// too; and with pop-up places in WebKit, as every CI check compares them (--control-webkit), read from the dataset as well.
const SETTINGS: ControlParityOptions = { widths: [1280, 1440], anchorWidths: [1280, 1440], settleMs: 250, maxUses: 3, maxKeys: 4, maxInputs: 2, film: true };
const options = (): ControlParityOptions => ({ ...SETTINGS, webkit: webkitBrowser });
const ROUTE = '/menu';
const viewport = VIEWPORTS[0]!;

/** The original's half, produced once into a dataset and read back as a check reads it. */
async function recorded(): Promise<{ half: NonNullable<ReturnType<typeof originalParity>>; done: () => Promise<void> }> {
	const dir = await mkdtemp(join(tmpdir(), 'original-parity-'));
	const conditions = originalConditions({ oldOrigin, newOrigin: sameOrigin });
	const writer = new DatasetWriter(dir, { site: 'fixture', originalId: '0'.repeat(64), conditions, versions: (await readLock()).producers, routes: [ROUTE], runner: 'test' });
	await writeParity(writer, ROUTE, viewport.name, await observeOldParity(browser, defaultEnv(oldOrigin), ROUTE, viewport, options()));
	await writer.add('routes', ROUTE, ROUTE, { kind: 'page', status: 200, contentType: 'text/html', chain: [] });
	// The route is whole for the tables written: a recording reads a route's table only once it is finished with it.
	writer.finish(ROUTE, ['control_parity', 'routes']);
	await writer.close();
	await commitDataset(dir);
	const half = originalParity(await openOriginal(dir), ROUTE, paritySettings(viewport, options()), []);
	assert.ok(half, 'the dataset holds control parity for the route under these settings');
	return { half, done: () => rm(dir, { recursive: true, force: true }) };
}

// What a row holds, without what the clock decides: how long each part took, and a filming's frames and their timing.
const steady = (u: Use) => {
	const { motion: _m, first: _f, close, ...rest } = u;
	return { ...rest, ...(close ? { close: { still: close.still } } : {}) };
};
const shape = (row: ParityRow) => ({ ...row, ms: 0, trials: row.trials.map((t) => ('leftOut' in t ? t : { ...t, first: { old: steady(t.first.old), port: steady(t.first.port) }, ...(t.second ? { second: { old: steady(t.second.old), port: steady(t.second.port) } } : {}) })) });
const verdicts = (row: ParityRow) => judgeControlParity(ROUTE, row).failures.map((f) => `${f.check} @${f.viewport ?? ''}: ${f.expected} | ${f.actual}`).sort();

test("control parity reading the original's half from its dataset makes the live row, and opens no page of the original", { timeout: 600_000 }, async (t) => {
	const { half, done } = await recorded();
	try {
		const sides = { old: defaultEnv(oldOrigin), new: defaultEnv(sameOrigin) };
		const live = await observeControlParity(browser, sides, ROUTE, viewport, options());
		const before = served.get(oldOrigin)!.length;
		const stored = await observeControlParity(browser, sides, ROUTE, viewport, options(), half);
		assert.deepEqual(served.get(oldOrigin)!.slice(before), [], 'no request reaches the original');
		t.diagnostic(`control parity took ${live.ms} ms observing the original, ${stored.ms} ms reading its half`);
		assert.ok(live.trials.some((t) => t.phase === 'anchor' && t.engine === 'WebKit' && !('leftOut' in t)), 'pop-up places were compared in WebKit');
		assert.ok(live.trials.some((t) => t.phase === 'use' && t.film) && live.trials.some((t) => t.phase === 'anchor') && live.trials.some((t) => t.phase === 'key') && live.trials.some((t) => t.phase === 'input'), 'every kind of trial ran');
		assert.deepEqual(shape(stored), shape(live));
		assert.deepEqual(verdicts(stored), verdicts(live));
		assert.deepEqual(verdicts(stored), []);
	} finally {
		await done();
	}
});

test("a defect seeded on the port is found with the original's half read from its dataset, its second pairs read there too", { timeout: 600_000 }, async () => {
	const { half, done } = await recorded();
	try {
		const sides = { old: defaultEnv(oldOrigin), new: defaultEnv(bugOrigin) };
		const live = await observeControlParity(browser, sides, ROUTE, viewport, options());
		const before = served.get(oldOrigin)!.length;
		const stored = await observeControlParity(browser, sides, ROUTE, viewport, options(), half);
		assert.deepEqual(served.get(oldOrigin)!.slice(before), [], 'no request reaches the original');
		const found = verdicts(stored);
		assert.ok(found.some((f) => f.startsWith('hit target over a control') && f.includes('button "Options"')), found.join('\n'));
		assert.ok(found.some((f) => f.startsWith('pop-up place (Chromium) @1440')), found.join('\n'));
		assert.ok(stored.trials.some((t) => 'second' in t && t.second), 'second pairs were taken, their old half from the dataset');
		assert.deepEqual(found, verdicts(live));
		assert.deepEqual(shape(stored), shape(live));
	} finally {
		await done();
	}
});
