// The shortcuts stage with the original's dataset: its old half (what the old page declares, each shortcut pressed twice on
// it) is read from the dataset's shortcuts table and only the new page is pressed, and the row and its verdicts are what a
// live check gets. A dataset produced without that table has the stage observed live, as without a dataset.
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { chromium } from 'playwright';
import { defaultEnv, LAUNCH } from '../../src/check/browser.ts';
import { originalConditions, runCheck } from '../../src/check/run.ts';
import { observeShortcuts } from '../../src/check/shortcuts.ts';
import { blocker } from '../../src/check/trackers.ts';
import type { Report } from '../../src/check/types.ts';
import { VIEWPORTS } from '../../src/check/types.ts';
import { readLock } from '../../src/data/original/lock.ts';
import { observeOriginal, writeObserved } from '../../src/data/original/produce.ts';
import { openOriginal, originalShortcuts } from '../../src/data/original/read.ts';
import { commitDataset, DatasetWriter } from '../../src/data/original/store.ts';
import { isSwitched } from '../../src/switch/state.ts';

const servers: Server[] = [];
after(() => {
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

/** Each server's page loads by a browser, by path. */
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

// An editor that declares Control+K on its search button and ⌘ B beside a list item, and Esc in the search it opens.
const editor = (bold: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Editor</title></head><body><main><h1>Editor</h1>
<button aria-keyshortcuts="Control+K" onclick="openSearch()">Search</button>
<ul><li>Bold <kbd>⌘</kbd><kbd>B</kbd></li></ul>
<p id="bold">Bold: off</p>
<div id="search" role="dialog" aria-label="Search" hidden><input aria-label="Query"><p>Close <kbd>Esc</kbd></p></div>
</main><script>
function openSearch() { document.getElementById('search').hidden = false; }
document.addEventListener('keydown', (e) => {
	if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); openSearch(); }
	else if (${bold} && (e.ctrlKey || e.metaKey) && e.key === 'b') { e.preventDefault(); const p = document.getElementById('bold'); p.textContent = p.textContent.endsWith('off') ? 'Bold: on' : 'Bold: off'; }
	else if (e.key === 'Escape') document.getElementById('search').hidden = true;
});
</script></body></html>`;

const pressFailures = (report: Report) => report.routes.flatMap((r) => r.failures.filter((f) => f.check.startsWith('press ')).map((f) => `${f.route} | ${f.check} | ${f.expected} | ${f.actual}`)).sort();

test("the shortcuts stage reads the original's old half from the dataset and finds what a live check finds", { timeout: 900_000 }, async (t) => {
	const routes = ['/keys', '/keys-bug'];
	const [oldOrigin, newOrigin] = await Promise.all([serve({ '/keys': editor(true), '/keys-bug': editor(true) }), serve({ '/keys': editor(true), '/keys-bug': editor(false) })]);
	const dir = await mkdtemp(join(tmpdir(), 'mm-original-shortcuts-'));
	const without = await mkdtemp(join(tmpdir(), 'mm-original-no-shortcuts-'));
	const browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
	try {
		const viewport = VIEWPORTS[0]!;
		const options = { oldOrigin, newOrigin, viewports: [viewport], shortcuts: true };
		const c = originalConditions(options);
		const envOf = (origin: string) => defaultEnv(origin, { freeze: c.freeze, block: blocker(c.block), sendWrites: c.sendWrites });
		const writer = new DatasetWriter(dir, { site: 'fixture', originalId: '0'.repeat(64), conditions: c, versions: (await readLock()).producers, routes, runner: 'test' });
		for (const route of routes) await writeObserved(writer, route, await observeOriginal(browser, envOf(oldOrigin), route, { viewports: c.viewports, explore: { ...c.journeys, serves: (path) => isSwitched([route], path) } }));
		await writer.close();
		await commitDataset(dir);
		const original = await openOriginal(dir);
		// The same dataset as one produced before the shortcuts table: its manifest names no such table.
		await cp(dir, without, { recursive: true });
		const manifest = JSON.parse(await readFile(join(without, 'manifest.json'), 'utf8')) as { tables: Record<string, unknown> };
		delete manifest.tables.shortcuts;
		await writeFile(join(without, 'manifest.json'), JSON.stringify(manifest));
		const older = await openOriginal(without);
		assert.equal(older.holds('shortcuts'), false);
		assert.equal(originalShortcuts(older, '/keys', viewport.name), undefined, 'a dataset without the table has no old half to read');

		for (const route of routes) {
			const stored = originalShortcuts(original, route, viewport.name)!;
			assert.deepEqual(stored.pressed.map((p) => p.shortcut.keys.join(' ')), ['ControlOrMeta+k', 'ControlOrMeta+b', 'Escape'], `${route}: the shortcuts the old page declares, each pressed`);
			assert.ok(stored.pressed.every((p) => p.olds.length === 2), `${route}: two old presses of each`);
			// The row: the stage observed live, and against the stored old half, is the same row.
			const sides = { old: envOf(oldOrigin), new: envOf(newOrigin) };
			let started = Date.now();
			const live = await observeShortcuts(browser, sides, route, viewport);
			const liveMs = Date.now() - started;
			started = Date.now();
			const read = await observeShortcuts(browser, sides, route, viewport, stored);
			t.diagnostic(`${route}: the shortcuts stage took ${liveMs} ms live, ${Date.now() - started} ms against the stored old half`);
			assert.deepEqual(read, live, `${route}: the same shortcuts row`);
			// The verdicts: a live check, a check reading the dataset, and one reading a dataset without the table.
			const old = opened.get(oldOrigin)!;
			const liveReport = await runCheck({ ...options, routes: [route], browser });
			let at = old.length;
			const storedReport = await runCheck({ ...options, routes: [route], browser, original });
			const storedOpens = old.slice(at).filter((p) => p === route).length;
			at = old.length;
			const olderReport = await runCheck({ ...options, routes: [route], browser, original: older });
			const olderOpens = old.slice(at).filter((p) => p === route).length;
			assert.deepEqual(storedReport.routes[0]!.shortcuts, liveReport.routes[0]!.shortcuts, `${route}: the same shortcuts summary with the dataset`);
			assert.deepEqual(pressFailures(storedReport), pressFailures(liveReport), `${route}: the same shortcut verdicts with the dataset`);
			assert.deepEqual(olderReport.routes[0]!.shortcuts, liveReport.routes[0]!.shortcuts, `${route}: a dataset without the table observes the stage live`);
			assert.deepEqual(pressFailures(olderReport), pressFailures(liveReport), `${route}: the same verdicts without the table`);
			assert.ok(!olderReport.routes[0]!.failures.some((f) => /not in the original dataset/.test(`${f.check} ${f.actual}`)), `${route}: a dataset without the table is not refused`);
			// Without the table the old page is loaded to find the shortcuts and twice per shortcut more than with it.
			t.diagnostic(`${route}: the old page was opened ${olderOpens} times by a check without the table, ${storedOpens} with it`);
			assert.ok(olderOpens - storedOpens >= 1 + 2 * stored.pressed.length, `${route}: the old page opened ${olderOpens} times without the table, ${storedOpens} with it`);
		}
		// The seeded defect: the new page ignores ⌘ B, and a check reading the dataset still says so.
		const bug = await runCheck({ ...options, routes: ['/keys-bug'], browser, original });
		assert.deepEqual(
			pressFailures(bug).map((f) => f.split(' | ').at(-1)),
			['new: nothing happens'],
		);
		assert.ok(pressFailures(bug)[0]!.includes('press ControlOrMeta+b'), pressFailures(bug).join('\n'));
		assert.deepEqual(pressFailures(await runCheck({ ...options, routes: ['/keys'], browser, original })), [], 'the page that answers ⌘ B is green');
	} finally {
		await browser.close();
		await Promise.all([dir, without].map((d) => rm(d, { recursive: true, force: true })));
	}
});
