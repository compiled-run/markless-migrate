import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../../src/check/browser.ts';
import { engineRows, foldEngine, type Engine } from '../../src/check/engines.ts';
import { runCheck } from '../../src/check/run.ts';
import { VIEWPORTS, type Failure } from '../../src/check/types.ts';

// A page with a button that shows a note, and a phone menu. `chromiumOnly` is a port whose button shows the note only in
// Chromium (its handler reads the user agent), as a port relying on one engine's behaviour would.
const page = (chromiumOnly: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Site</title><style>
body{margin:0;font:16px sans-serif} header{display:flex;gap:16px;padding:12px} #toggle{display:none}
@media (max-width: 700px) { #toggle{display:block} }
[role=menu]{position:fixed;top:60px;left:20px;width:200px;background:#fff;border:1px solid #888;padding:8px}
</style></head><body><header><a href="/">Home</a><button id="toggle" aria-haspopup="menu" aria-expanded="false" aria-controls="menu">Menu</button></header>
<div role="menu" id="menu" aria-label="Site" hidden><a role="menuitem" href="/">Home</a></div>
<main><h1>Home</h1><button id="show" type="button">Show details</button><p id="note" hidden>Opening hours are nine to five.</p></main>
<script>
document.getElementById('show').onclick = () => { ${chromiumOnly ? "if (!navigator.userAgent.includes('Chrome')) return; " : ''}document.getElementById('note').hidden = false; };
toggle.onclick = () => { menu.hidden = false; toggle.setAttribute('aria-expanded', 'true'); };
</script></body></html>`;

let browser: Browser;
const servers: Server[] = [];
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

function serve(html: string): Promise<string> {
	const server = createServer((req, res) => {
		if (new URL(req.url ?? '/', 'http://x').pathname !== '/') return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

const about = (f: Failure) => !f.accepted && f.check.includes('Show details');

test('a click the port answers only in Chromium is red in Firefox and in WebKit, each row naming its engine, and a stage an engine cannot run is listed as not run there with why', async () => {
	const [a, b] = await Promise.all([serve(page(false)), serve(page(true))]);
	const report = await runCheck({ oldOrigin: a, newOrigin: b, routes: ['/'], viewports: VIEWPORTS, browser, concurrency: 1, touch: { profiles: ['android'] }, behaviourEngines: ['firefox', 'webkit'] });
	const route = report.routes[0]!;
	const red = route.failures.filter(about);
	const lines = route.failures.map((f) => `${f.engine ?? '-'} | ${f.check}: ${f.actual}`);
	assert.ok(red.some((f) => f.engine === 'Firefox' && f.check.startsWith('in Firefox: ')), JSON.stringify(lines));
	assert.ok(red.some((f) => f.engine === 'WebKit' && f.check.startsWith('in WebKit: ')), JSON.stringify(lines));
	// Chromium's port answers the click as its original does.
	assert.ok(!red.some((f) => f.engine === undefined), JSON.stringify(lines));
	const rows = route.engines ?? [];
	assert.ok(rows.some((r) => r.engine === 'Firefox' && r.stage === 'journeys' && !r.notRun), JSON.stringify(rows));
	assert.ok(rows.some((r) => r.engine === 'WebKit' && r.stage === 'journeys' && !r.notRun), JSON.stringify(rows));
	assert.ok(rows.some((r) => r.engine === 'WebKit' && r.stage === 'menus' && r.viewport === 'mobile' && !r.notRun), JSON.stringify(rows));
	const notRun = rows.find((r) => r.engine === 'Firefox' && r.stage === 'menus' && r.viewport === 'mobile');
	assert.ok(notRun?.notRun, JSON.stringify(rows));
	assert.match(notRun.notRun, /Firefox/);
});

test("seeded defect: each engine's own pass (a run of its own), folded into Chromium's result, gives the rows the inline engines give", async () => {
	const [a, b] = await Promise.all([serve(page(false)), serve(page(true))]);
	const base = { oldOrigin: a, newOrigin: b, routes: ['/'], viewports: VIEWPORTS, browser, concurrency: 1, touch: { profiles: ['android' as const] } };
	const inline = (await runCheck({ ...base, behaviourEngines: ['firefox', 'webkit'] })).routes[0]!;
	let folded = (await runCheck(base)).routes[0]!;
	assert.deepEqual(folded.engines, undefined, "Chromium's own check runs no other engine");
	for (const engine of ['firefox', 'webkit'] as Engine[]) {
		const pass = (await runCheck({ ...base, enginePass: engine })).routes[0]!;
		assert.ok(pass.failures.every((f) => f.engine), `the ${engine} pass makes only rows of its engine: ${JSON.stringify(pass.failures.map((f) => f.check))}`);
		folded = foldEngine(folded, engine, pass);
	}
	// A row is its engine, dimension, check and width. Its evidence text can differ between two runs of the same stage: under a
	// loaded machine one Firefox run lacked the view-change reading ("answers with: the view changes at ...") the other had.
	const rows = (r: typeof inline) => r.failures.filter((f) => f.engine).map((f) => `${f.engine} | ${f.dimension} | ${f.check} | ${f.viewport ?? ''}`).sort();
	assert.ok(rows(folded).some((line) => line.startsWith('Firefox') && line.includes('Show details')), JSON.stringify(rows(folded)));
	assert.ok(rows(folded).some((line) => line.startsWith('WebKit') && line.includes('Show details')), JSON.stringify(rows(folded)));
	assert.deepEqual(rows(folded), rows(inline));
	assert.deepEqual(folded.engines, inline.engines);
	assert.deepEqual(folded.enginePasses?.map((p) => `${p.engine} ${p.finished}`), ['Firefox true', 'WebKit true']);
	assert.equal(folded.ok, inline.ok);
});

test('an identical port is green in every engine', async () => {
	const [a, b] = await Promise.all([serve(page(false)), serve(page(false))]);
	const report = await runCheck({ oldOrigin: a, newOrigin: b, routes: ['/'], viewports: VIEWPORTS, browser, concurrency: 1, touch: { profiles: ['android'] }, behaviourEngines: ['firefox', 'webkit'] });
	const route = report.routes[0]!;
	assert.deepEqual(route.failures.filter((f) => !f.accepted && f.engine).map((f) => `${f.check}: ${f.actual}`), []);
});

test('the engine rows say which behaviour stages ran in each engine and which could not, from the stages the route ran', () => {
	const rows = engineRows(['firefox', 'webkit'], { journeys: ['desktop'], menus: ['desktop', 'mobile'], shortcuts: ['desktop'] }, [{ name: 'desktop', isMobile: false }, { name: 'mobile', isMobile: true }]);
	assert.deepEqual(
		rows.map((r) => `${r.engine} ${r.stage} ${r.viewport}${r.notRun ? ' not run' : ''}`),
		['Firefox journeys desktop', 'Firefox menus desktop', 'Firefox menus mobile not run', 'Firefox shortcuts desktop', 'WebKit journeys desktop', 'WebKit menus desktop', 'WebKit menus mobile', 'WebKit shortcuts desktop'],
	);
	// A check whose first width is a phone explores it there: Firefox cannot, and says so.
	assert.ok(engineRows(['firefox'], { journeys: ['mobile'] }, [{ name: 'mobile', isMobile: true }])[0]!.notRun);
});

// A menu whose item is a link that opens its page in a new tab, as a docs page's "View as Markdown" does: choosing it
// closes the menu and puts focus back on the menu's button. In Firefox the new tab takes the window's focus, and the old
// page's focused element no longer matches `:focus` though it is still `document.activeElement`. `slowTab` serves the
// tab's page a second late, so the new tab opens later on that side; `dropsFocus` is a port that leaves focus nowhere.
const tabMenu = (dropsFocus: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Docs</title><style>
body{margin:0;font:16px sans-serif} main{padding:16px} [role=menu]{position:absolute;top:60px;left:16px;background:#fff;border:1px solid #888;padding:8px}
</style></head><body><main><h1>Docs</h1><button id="more" aria-haspopup="menu" aria-expanded="false" aria-controls="menu">More</button>
<div role="menu" id="menu" aria-label="More" hidden><a role="menuitem" tabindex="-1" href="/page.md" target="_blank" rel="noopener noreferrer">View as Markdown</a></div></main>
<script>
const close = () => { menu.hidden = true; more.setAttribute('aria-expanded', 'false'); ${dropsFocus ? 'document.activeElement.blur();' : 'more.focus();'} };
more.onclick = () => { if (!menu.hidden) return close(); menu.hidden = false; more.setAttribute('aria-expanded', 'true'); menu.querySelector('a').focus(); };
menu.querySelector('a').onclick = () => close();
menu.querySelector('a').onkeydown = (e) => { if (e.key === ' ') { e.preventDefault(); e.target.click(); } else if (e.key === 'Escape') close(); };
</script></body></html>`;

function serveTabMenu(html: string, slowTab: boolean): Promise<string> {
	const server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		if (path === '/') return void res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
		if (path === '/page.md') return void setTimeout(() => res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8' }).end('# Docs\n'), slowTab ? 1_500 : 0);
		res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

const focusRows = (failures: readonly Failure[]) => failures.filter((f) => !f.accepted && f.engine === 'Firefox' && f.check.includes('View as Markdown')).map((f) => `${f.check}: ${f.expected} | ${f.actual}`);

test('in Firefox, focus after a menu item opened a new tab is read where the page put it, however soon the tab opened on each side', async () => {
	const [a, b] = await Promise.all([serveTabMenu(tabMenu(false), false), serveTabMenu(tabMenu(false), true)]);
	const route = (await runCheck({ oldOrigin: a, newOrigin: b, routes: ['/'], viewports: VIEWPORTS, browser, concurrency: 1, enginePass: 'firefox' })).routes[0]!;
	assert.deepEqual(focusRows(route.failures), []);
});

test('seeded defect: in Firefox, a port that leaves focus nowhere after a menu item opened a new tab is red', async () => {
	const [a, b] = await Promise.all([serveTabMenu(tabMenu(false), false), serveTabMenu(tabMenu(true), true)]);
	const route = (await runCheck({ oldOrigin: a, newOrigin: b, routes: ['/'], viewports: VIEWPORTS, browser, concurrency: 1, enginePass: 'firefox' })).routes[0]!;
	const rows = focusRows(route.failures);
	assert.ok(rows.some((r) => r.includes('focus on button "More"') && r.includes('focus on body')), JSON.stringify(rows));
});
