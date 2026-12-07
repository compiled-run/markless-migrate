// A repeated template part is explored once: /a owns the Copy button /a and /b show the same (same recorded rows and markup on
// the old side; same component, input, code, markup and style on the new side), and /b carries /a's rows. Seeded defects:
// one in the shared part is reported on every route; one on one route only is caught there by its own checks, or, when it
// changes nothing a per-route check reads (only what the control does), by the audit.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { LayoutSurvey } from '../../src/check/layout-survey.ts';
import { observedRecordings } from '../../src/check/parts-cli.ts';
import { recordedParts, type PartsManifest, type RecordedParts } from '../../src/check/parts.ts';
import { runCheck } from '../../src/check/run.ts';
import { readClosures } from '../../src/check/ship-key.ts';
import { DirObservations } from '../../src/data/store.ts';
import type { RouteResult } from '../../src/check/types.ts';

// Why each control was or was not carried, in the test's output when an assertion fails.
process.env.MARKLESS_MIGRATE_PARTS_LOG = '1';

const servers: Server[] = [];
const dirs: string[] = [];
after(async () => {
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
	await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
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

// The old side: each route's Copy shows what it copied; /c's copies other text, so its recorded rows differ.
const oldPage = (name: string, copies: string) => `<!doctype html><html lang="en"><head><title>${name}</title></head><body><main><h1>${name}</h1>
<div class="demo"><button class="copy">Copy</button><p class="copied" hidden></p></div>
<button id="own">${name} action</button><p id="own-out"></p>
<script>
document.querySelector('.copy').addEventListener('click', () => { const p = document.querySelector('.copied'); p.textContent = ${JSON.stringify(copies)}; p.hidden = false; });
document.getElementById('own').addEventListener('click', () => { document.getElementById('own-out').textContent = '${name} done'; });
</script></main></body></html>`;

// The new side as a Markless page: rendered between the page markers, naming its route module. `deadCopy`: the port's Copy shows
// nothing; `deadOwn`: the route's own button does nothing; `copyClass`: the Copy button's class as rendered. /b's stylesheet
// declares the same custom properties in another order, as two pages' stylesheets do: its computed style lists them in that order.
const newPage = (name: string, copies: string, o: { deadCopy?: boolean; deadOwn?: boolean; copyClass?: string } = {}) => `<!doctype html><html lang="en"><head><title>${name}</title><style>:root { ${name === 'B' ? '--y: 2; --x: 1' : '--x: 1; --y: 2'} }</style></head><body><!--markless:page-start--><main><h1>${name}</h1>
<div class="demo"><button class="${o.copyClass ?? 'copy'}">Copy</button><p class="copied" hidden></p></div>
<button id="own">${name} action</button><p id="own-out"></p></main><!--markless:page-end-->
<script type="@markless/core/route">{"file":"pages/${name.toLowerCase()}.tsrx"}</script>
<script>
document.querySelector('.demo button').addEventListener('click', () => { ${o.deadCopy ? '' : `const p = document.querySelector('.copied'); p.textContent = ${JSON.stringify(copies)}; p.hidden = false;`} });
document.getElementById('own').addEventListener('click', () => { ${o.deadOwn ? '' : `document.getElementById('own-out').textContent = '${name} done';`} });
</script></body></html>`;

const SITE = ['/a', '/b', '/c'];
const COPIES: Record<string, string> = { '/a': 'pnpm add x', '/b': 'pnpm add x', '/c': 'npm install y' };
const oldSite = Object.fromEntries(SITE.map((r) => [r, oldPage(r.slice(1).toUpperCase(), COPIES[r]!)]));
const newSite = (each: (route: string) => Parameters<typeof newPage>[2]) => Object.fromEntries(SITE.map((r) => [r, newPage(r.slice(1).toUpperCase(), COPIES[r]!, each(r))]));

// Convert's manifest: every page renders the demo component at the same place (main is the first node, the demo its second child).
const manifest: PartsManifest = { version: 1, pages: Object.fromEntries(SITE.map((r) => [`pages${r}.tsrx`, [{ component: 'components/demo.tsrx', input: '{"props":{},"slot":null}', path: [0, 1], tag: 'div' }]])) };
// The build's closures: the component's own action, and each page's root handler, whose page module hashes with its path.
const closures = readClosures(
	JSON.stringify({
		version: 2,
		modules: ['components/demo.tsrx?markless-symbols', 'lib/registry.ts', ...SITE.map((r) => `pages${r}.tsrx?markless-symbols`)],
		moduleHashes: ['h-demo', 'h-registry', ...SITE.map((r) => `h-page${r.slice(1)}`)],
		closures: [[0], ...SITE.map((_, i) => [1, i + 2])],
		routes: SITE.map((r, i) => ({ route: `pages${r}.tsrx`, consumers: [{ key: 'action:components/demo.tsrx#h1:click', kind: 'action', closure: 0 }, { key: `action:pages${r}.tsrx#h0:click`, kind: 'action', closure: i + 1 }] })),
	}),
);

const copy = (r: RouteResult) => r.coverage!.elements.find((e) => e.element === 'button "Copy"')!;
const journeys = (r: RouteResult) => (r.journeys ?? []).map((j) => j.name);
const copyFindings = (r: RouteResult) => r.failures.filter((f) => f.check.startsWith('click button "Copy"'));
/** A route's findings with each reference to the route that drove the control expanded to what that route found. */
const expanded = (r: RouteResult) => r.failures.map((f) => `${f.dimension}: ${f.check.replace(/, on \/\w+, which shows the same control$/, '')}`).sort();

/** The old side's recording, as `check parts` reads it from an earlier run's observations, and that run's results (every route checking every control). */
async function recorded(oldOrigin: string, newOrigin: string): Promise<{ parts: RecordedParts; plain: Record<string, RouteResult> }> {
	let survey: LayoutSurvey | undefined;
	await runCheck({ oldOrigin, newOrigin, routes: SITE, templates: { site: SITE }, writeLayoutSurvey: async (s) => void (survey = s) });
	const observations = await mkdtemp(join(tmpdir(), 'shared-parts-obs-'));
	dirs.push(observations);
	const plain = Object.fromEntries((await runCheck({ oldOrigin, newOrigin, routes: SITE, templates: { site: SITE }, observations: new DirObservations(observations) })).routes.map((r) => [r.route, r]));
	const recordings = await observedRecordings([observations]);
	return { parts: recordedParts(survey!.roles[0]!.routes, (route) => recordings.get(route)), plain };
}

test('a part two routes show the same is explored on one; its defect is every such route’s, a route’s own defect is that route’s, and the findings are the ones every route finds checking every control', async () => {
	const oldOrigin = await serve(oldSite);
	const newOrigin = await serve(newSite((r) => ({ deadCopy: true, deadOwn: r === '/b' })));
	const { parts, plain } = await recorded(oldOrigin, newOrigin);
	assert.equal(parts.routes['/a']!['page|button|Copy|0'], parts.routes['/b']!['page|button|Copy|0'], 'Copy on /a and /b: the same markup and recorded rows');
	assert.notEqual(parts.routes['/a']!['page|button|Copy|0'], parts.routes['/c']!['page|button|Copy|0'], "/c's Copy copies other text: its recorded rows differ");

	const shared = Object.fromEntries((await runCheck({ oldOrigin, newOrigin, routes: SITE, templates: { site: SITE }, recordedParts: parts, partsManifest: manifest, closures, audit: { share: 0, seed: 1 } })).routes.map((r) => [r.route, r]));
	assert.equal(copy(shared['/b']!).shared, '/a', SITE.map((r) => `${r}: ${JSON.stringify(copy(shared[r]!))}`).join('; '));
	assert.ok(!journeys(shared['/b']!).includes('click button "Copy"'), 'no journey of /b uses the Copy it carries');
	assert.equal(copy(shared['/c']!).shared, undefined);

	// The seeded defect in the shared part: reported on every route that shows it, /b's copy naming where it was driven.
	for (const route of SITE) assert.ok(copyFindings(shared[route]!).length, `${route}: ${shared[route]!.failures.map((f) => f.check).join('\n')}`);
	assert.ok(copyFindings(shared['/b']!).every((f) => f.check.endsWith(', on /a, which shows the same control')));
	// The seeded defect of one route: its own button, checked on its own route by its own journeys.
	assert.ok(shared['/b']!.failures.some((f) => f.check.startsWith('click button "B action"')));
	for (const route of ['/a', '/c']) assert.ok(!shared[route]!.failures.some((f) => f.check.includes('B action')));
	// The same rows come out: each route's findings, references expanded, are the ones it finds checking every control itself.
	for (const route of SITE) assert.deepEqual(expanded(shared[route]!), expanded(plain[route]!), route);
});

test('a defect of a shared part on one route is caught there: by its own checks when it shows at load, by the audit when only what the control does differs', async () => {
	const oldOrigin = await serve(oldSite);
	const { parts } = await recorded(oldOrigin, await serve(newSite(() => ({}))));
	const run = async (newOrigin: string, share: number) => Object.fromEntries((await runCheck({ oldOrigin, newOrigin, routes: SITE, templates: { site: SITE }, recordedParts: parts, partsManifest: manifest, closures, audit: { share, seed: 1 } })).routes.map((r) => [r.route, r]));

	// /b's Copy renders with another class: its markup at load differs from /a's, so /b checks its Copy itself and finds the defect.
	const restyled = await run(await serve(newSite((r) => (r === '/b' ? { copyClass: 'copy-b', deadCopy: true } : {}))), 0);
	assert.equal(copy(restyled['/b']!).shared, undefined);
	assert.ok(copyFindings(restyled['/b']!).length, restyled['/b']!.failures.map((f) => f.check).join('\n'));

	// /b's Copy looks the same and does nothing: carried, /b would take /a's clean rows; audited, /b explores it and its rows differ.
	const silent = await serve(newSite((r) => (r === '/b' ? { deadCopy: true } : {})));
	const carried = await run(silent, 0);
	assert.equal(copy(carried['/b']!).shared, '/a');
	assert.ok(!copyFindings(carried['/b']!).length, 'with no audit the carried rows are /a’s: this is what the audit is for');
	const audited = await run(silent, 1);
	assert.deepEqual(copy(audited['/b']!).audit, { owner: '/a', as: 'page|button|Copy|0' });
	assert.ok(copyFindings(audited['/b']!).length, 'the audited route explores the control itself');
	const audit = audited['/b']!.failures.find((f) => f.check === 'audit of the shared part button "Copy"');
	assert.ok(audit, audited['/b']!.failures.map((f) => f.check).join('\n'));
	assert.ok(!audited['/b']!.ok);
});
