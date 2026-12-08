import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { journeyControls, keepJourneys, packCode, packsRan, replayReusing, type JourneyReuse } from '../src/check/journey-reuse.ts';
import type { Journey } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

let browser: Browser;
before(async () => void (browser = await chromium.launch()));
after(() => browser.close());

const click = (name: string): Journey => ({ name: `click ${name}`, steps: [{ action: 'click', target: { role: 'button', name, nth: 0 } }] });

test('a journey is read control by control only when every step acts on a control', () => {
	assert.deepEqual(journeyControls(click('A')), [{ role: 'button', name: 'A', nth: 0 }]);
	assert.equal(journeyControls({ name: 'tab', steps: [{ action: 'key', key: 'Tab', target: { role: 'button', name: 'A', nth: 0 } }] } as Journey), undefined, 'a key where focus is acts on the page');
	assert.equal(journeyControls({ name: 'out', steps: [{ action: 'outside', target: { role: 'dialog', name: 'D', nth: 0 } }] }), undefined);
	assert.equal(journeyControls({ ...click('A'), destructive: true }), undefined);
	assert.equal(journeyControls({ ...click('A'), start: '/other' }), undefined);
});

test("the scripts a journey ran are the packs the build says they hold, other files of the site, and the page's inline scripts", () => {
	const closures = { packs: new Map([['p-a', 'ha'], ['p-b', 'hb'], ['p-c', '']]), packOfFile: new Map([['/build/a.js', 'p-a'], ['/build/b.js', 'p-b'], ['/build/c.js', 'p-c']]) };
	assert.deepEqual(packsRan(['http://x.test/build/a.js', 'https://cdn.example/lib.js', '', 'node:internal'], 'http://x.test', closures), { packs: { 'p-a': 'ha' }, files: [], inline: false });
	assert.deepEqual(packsRan(['http://x.test/build/a.js', 'http://x.test/docs/page', 'http://x.test/_markless/links/x1.js', 'http://x.test/vendor/x.js'], 'http://x.test', closures), { packs: { 'p-a': 'ha' }, files: ['/vendor/x.js'], inline: true }, "the router's link table is where links lead, not the page's code");
	assert.equal(packsRan(['http://x.test/build/c.js'], 'http://x.test', closures), undefined, 'a pack with no code hash');
});

test("a journey is taken back while its control and the packs it ran are as they were, and replayed when either changed", async () => {
	const files: Record<string, string> = {
		'/build/a.js': "document.querySelector('#a').addEventListener('click', () => { document.querySelector('#out').textContent = 'A clicked'; });",
		'/build/b.js': "document.querySelector('#b').addEventListener('click', () => { document.querySelector('#out').textContent = 'B clicked'; });",
	};
	let bMarkup = '<button id="b">B</button>';
	let inline = "<script>document.addEventListener('click', () => void 0);</script>";
	const server = createServer((req, res) => {
		if (req.url === '/') return void res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><main><button id="a">A</button>${bMarkup}<p id="out"></p></main>${inline}<script src="/build/a.js"></script><script src="/build/b.js"></script>`);
		const body = files[req.url ?? ''];
		if (body === undefined) return void res.writeHead(404).end();
		res.writeHead(200, { 'content-type': 'text/javascript' }).end(body);
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	try {
		const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		const dir = await mkdtemp(join(tmpdir(), 'journeys-'));
		const packs = new Map([['p-a', 'a1'], ['p-b', 'b1']]);
		const reuseOf = (): JourneyReuse => ({ dir, base: 'base', closures: { packs, packOfFile: new Map([['/build/a.js', 'p-a'], ['/build/b.js', 'p-b']]) }, usable: async () => true, tally: { taken: 0, replayed: 0 }, pending: [] });
		const journeys = [click('A'), click('B')];
		const plain: string[] = [];
		const check = async () => {
			const reuse = reuseOf();
			const runs = await replayReusing(browser, defaultEnv(origin), '/', VIEWPORTS[0]!, journeys, reuse, async (rest) => (plain.push(...rest.map((j) => j.name)), rest.map(() => [])));
			await keepJourneys(reuse);
			return { runs, tally: reuse.tally };
		};
		const first = await check();
		assert.deepEqual(first.tally, { taken: 0, replayed: 2 });
		assert.deepEqual(plain, [], 'both journeys are read control by control');
		const again = await check();
		assert.deepEqual(again.tally, { taken: 2, replayed: 0 });
		assert.deepEqual(JSON.stringify(again.runs), JSON.stringify(first.runs), 'taken back as replayed');
		bMarkup = '<button id="b" class="wide">B</button>';
		assert.deepEqual((await check()).tally, { taken: 1, replayed: 1 }, "B's markup changed: B alone is replayed");
		packs.set('p-a', 'a2');
		assert.deepEqual((await check()).tally, { taken: 1, replayed: 1 }, "a module of the pack A's click ran changed: A alone is replayed");
		packs.set('p-a', 'a1');
		await check();
		inline = "<script>document.addEventListener('click', () => {});</script>";
		assert.deepEqual((await check()).tally, { taken: 0, replayed: 2 }, 'an inline script the clicks run changed: both are replayed');
	} finally {
		server.close();
	}
});

test("a pack counts by the members this route's handlers can run: another route's module bundled beside them changing leaves the journey's key alone", () => {
	const closures = (dialog: string, other: string) => ({ packs: new Map([['shared', `${dialog}${other}`]]), packOfFile: new Map([['/build/s.js', 'shared']]), packMembers: new Map([['shared', ['lib/parts/dialog.ts', 'lib/parts/chart.ts']]]) });
	const runs = (dialog: string) => new Map([['lib/parts/dialog.ts', dialog], ['pages/a.tsrx', 'p1']]);
	const before = packCode('shared', closures('d1', 'c1'), runs('d1'));
	assert.equal(packCode('shared', closures('d1', 'c2'), runs('d1')), before, 'the chart is no code this route can run');
	assert.notEqual(packCode('shared', closures('d2', 'c1'), runs('d2')), before, 'the dialog is');
	assert.notEqual(packCode('shared', closures('d1', 'c1'), new Map([...runs('d1'), ['lib/parts/chart.ts', 'c1']])), before, 'a member the route can now reach counts from then on');
	assert.equal(packCode('shared', closures('d1', 'c1')), 'd1c1', "without the route's closures every member counts");
	assert.equal(packCode('shared', closures('d1', 'c1'), new Map([['lib/parts/dialog.ts', '']])), undefined, 'a member with no code hash');
	assert.deepEqual(packsRan(['http://x.test/build/s.js'], 'http://x.test', closures('d1', 'c1'), runs('d1'))?.packs, { shared: before });
});
