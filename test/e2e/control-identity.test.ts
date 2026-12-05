// A control of a page's own content that two routes show the same on both sides (old: markup, handlers, component state; new:
// markup, the code its input events run in the build, the served state) is explored on one route, and the other carries its
// findings; a control whose facts differ on either side is checked on its own route. Checked against the same site with no
// build facts, where every route checks every control itself: the findings are the same once the references are expanded.
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { runCheck } from '../../src/check/run.ts';
import { readClosures } from '../../src/check/ship-key.ts';
import type { RouteResult } from '../../src/check/types.ts';

// Why each control was or was not found the same, in the test's output when an assertion fails.
process.env.MARKLESS_MIGRATE_IDENTITY_LOG = '1';

const servers: Server[] = [];
after(() => {
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

function serve(site: Record<string, string>): Promise<string> {
	const server = createServer((req, res) => {
		const body = site[new URL(req.url ?? '/', 'http://x').pathname];
		if (body === undefined) return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title>');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(body);
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

// The old side renders as React does: each control's handler is a prop its root listener reads, and the component above it holds
// the text it copies. /c's Copy button looks the same but copies other text: its component state differs.
const oldPage = (name: string, copies: string) => `<!doctype html><html lang="en"><head><title>${name}</title></head><body><main><h1>${name}</h1>
<div class="demo"><button id="copy" class="copy">Copy</button><p id="copied" hidden>Copied</p></div>
<button id="own">${name} action</button><p id="own-out"></p>
<script>
function Copy() {}
const copy = document.getElementById('copy');
copy['__reactProps$k'] = { onClick: () => { document.getElementById('copied').hidden = false; } };
copy['__reactFiber$k'] = { type: 'button', return: { type: Copy, memoizedProps: { text: ${JSON.stringify(copies)} }, memoizedState: null, return: null } };
function Own() {}
const own = document.getElementById('own');
own['__reactProps$k'] = { onClick: () => { document.getElementById('own-out').textContent = '${name} done'; } };
own['__reactFiber$k'] = { type: 'button', return: { type: Own, memoizedProps: { page: '${name}' }, memoizedState: null, return: null } };
document.addEventListener('click', (e) => { const props = e.target['__reactProps$k']; if (props && props.onClick) props.onClick(e); });
</script></main></body></html>`;

// The new side as a Markless page: its route module and served state, and controls that answer as the build's code does.
// `deadCopy`: the port's Copy button shows nothing (a defect of the control every route shares); `deadOwn`: /b's own button
// does nothing (a defect of that route alone); `state`: what the page serves as its state.
const newPage = (name: string, o: { deadCopy?: boolean; deadOwn?: boolean; state?: string } = {}) => `<!doctype html><html lang="en"><head><title>${name}</title></head><body><main><h1>${name}</h1>
<div class="demo"><button id="copy" class="copy">Copy</button><p id="copied" hidden>Copied</p></div>
<button id="own">${name} action</button><p id="own-out"></p>
<script type="@markless/core/route">{"file":"pages/doc.tsrx"}</script>
<script type="markless/state">${o.state ?? '{"version":1,"cells":[]}'}</script>
<script>
document.getElementById('copy').addEventListener('click', () => { ${o.deadCopy ? '' : "document.getElementById('copied').hidden = false;"} });
document.getElementById('own').addEventListener('click', () => { ${o.deadOwn ? '' : `document.getElementById('own-out').textContent = '${name} done';`} });
</script></main></body></html>`;

// The build's facts: the one page module every route is served by, and its input-event consumers with their closures.
const closures = readClosures(
	JSON.stringify({
		version: 2,
		modules: ['pages/doc.tsrx', 'lib/copy.ts'],
		moduleHashes: ['h-doc', 'h-copy'],
		closures: [[0, 1]],
		routes: [{ route: 'pages/doc.tsrx', consumers: [{ key: 'action:pages/doc.tsrx#h1:click', kind: 'action', closure: 0 }] }],
	}),
);

const SITE = ['/a', '/b', '/c'];
const oldSite = { '/a': oldPage('A', 'pnpm add x'), '/b': oldPage('B', 'pnpm add x'), '/c': oldPage('C', 'npm install y') };
const newSite = (b: Parameters<typeof newPage>[1] = {}) => ({ '/a': newPage('A', { deadCopy: true }), '/b': newPage('B', { deadCopy: true, deadOwn: true, ...b }), '/c': newPage('C', { deadCopy: true }) });

const copy = (r: RouteResult) => r.coverage!.elements.find((e) => e.element === 'button "Copy"')!;
const journeys = (r: RouteResult) => (r.journeys ?? []).map((j) => j.name);
/** A route's findings with each reference to the route that drove the control expanded to what that route found. */
const expanded = (r: RouteResult) => r.failures.map((f) => `${f.dimension}: ${f.check.replace(/, on \/\w+, which shows the same control$/, '')}`).sort();

test('a control both sides show the same on two routes is explored on one, and its findings are every such route’s; one that differs on either side is checked on its route', async () => {
	const oldOrigin = await serve(oldSite);
	const shared = await serve(newSite());
	const run = async (newOrigin: string, facts: boolean) => Object.fromEntries((await runCheck({ oldOrigin, newOrigin, routes: SITE, templates: { site: SITE }, ...(facts ? { closures } : {}) })).routes.map((r) => [r.route, r]));
	const [withFacts, without] = await Promise.all([run(shared, true), run(shared, false)]);

	assert.equal(copy(withFacts['/b']!).shared, '/a', `Copy is the same on /a and /b on both sides: /a explores it (${SITE.map((r) => `${r}: ${JSON.stringify(copy(withFacts[r]!))}`).join('; ')})`);
	assert.equal(copy(withFacts['/b']!).layout, false);
	assert.ok(!journeys(withFacts['/b']!).includes('click button "Copy"'), journeys(withFacts['/b']!).join('\n'));
	assert.equal(copy(withFacts['/c']!).shared, undefined, "/c's Copy copies other text: its old component state differs");
	assert.ok(journeys(withFacts['/c']!).includes('click button "Copy"'));

	// The seeded defects: the shared Copy is red on every route that has it, /b's own button on /b alone.
	for (const route of SITE) assert.ok(withFacts[route]!.failures.some((f) => f.check.startsWith('click button "Copy"')), `${route}: ${withFacts[route]!.failures.map((f) => f.check).join('\n')}`);
	assert.ok(withFacts['/b']!.failures.some((f) => f.check.startsWith('click button "Copy"') && f.check.endsWith(', on /a, which shows the same control')), 'the finding /b carries names where it was driven');
	assert.ok(withFacts['/b']!.failures.some((f) => f.check.startsWith('click button "B action"')));
	for (const route of ['/a', '/c']) assert.ok(!withFacts[route]!.failures.some((f) => f.check.includes('B action')));

	// Checks no less: each route's findings, references expanded, are what it finds checking every control itself.
	for (const route of SITE) assert.deepEqual(expanded(withFacts[route]!), expanded(without[route]!), route);
	assert.ok(journeys(without['/b']!).includes('click button "Copy"'), 'with no build facts every route explores its own Copy');
});

test('a control whose new side serves other state on one route is checked on that route', async () => {
	const oldOrigin = await serve(oldSite);
	const newOrigin = await serve(newSite({ state: '{"version":1,"cells":[{"name":"copied","value":true}]}' }));
	const routes = Object.fromEntries((await runCheck({ oldOrigin, newOrigin, routes: SITE, templates: { site: SITE }, closures })).routes.map((r) => [r.route, r]));
	assert.equal(copy(routes['/b']!).shared, undefined);
	assert.ok(journeys(routes['/b']!).includes('click button "Copy"'));
	assert.ok(routes['/b']!.failures.some((f) => f.check.startsWith('click button "Copy"') && !f.check.includes('which shows the same control')));
});
