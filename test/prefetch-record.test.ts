import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { expectedStatus } from '../src/check/expected-status.ts';
import { agreed, keptOf, probeConcurrency, recordPrefetch as record } from '../src/prefetch/record.ts';
import type { PrefetchFacts, PrefetchRequest } from '../src/prefetch/facts.ts';

// Recorded now, with everything it measured: what each test reads. Read back, a recording is only what it decides.
const recordPrefetch = async (...args: Parameters<typeof record>): Promise<PrefetchFacts> => {
	const facts = await record(...args);
	assert.ok('triggers' in facts, 'recorded now, not read back');
	return facts;
};

// Each site is a prefix with its own way of fetching pages ahead, written as plain scripts so no framework is named.
const ROUTER = `
const cache = new Map();
const data = (path) => cache.get(path) ?? (cache.set(path, fetch(path + '.data').then((r) => r.json())), cache.get(path));
window.__ahead = (a) => void data(new URL(a.href).pathname);
document.addEventListener('click', async (e) => {
	const a = e.target.closest('a[href]');
	if (!a || e.defaultPrevented) return;
	e.preventDefault();
	const page = await data(new URL(a.href).pathname);
	history.pushState(null, '', a.href);
	document.querySelector('h1').textContent = page.title;
});`;
const MODES: Record<string, string> = {
	hover: `${ROUTER} document.addEventListener('mouseover', (e) => { const a = e.target.closest('a[href]'); if (a) __ahead(a); });`,
	press: `${ROUTER} document.addEventListener('pointerdown', (e) => { const a = e.target.closest('a[href]'); if (a) __ahead(a); });`,
	viewport: `${ROUTER} const io = new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && __ahead(x.target))); document.querySelectorAll('a[href]').forEach((a) => io.observe(a));`,
	load: `${ROUTER} addEventListener('load', () => document.querySelectorAll('a[href]').forEach(__ahead));`,
	gated: `${ROUTER} const c = navigator.connection; if (c && c.effectiveType === '4g' && !c.saveData) { const io = new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && __ahead(x.target))); document.querySelectorAll('a[href]').forEach((a) => io.observe(a)); }`,
	none: '',
	idle: `${ROUTER} addEventListener('load', () => setTimeout(() => document.querySelectorAll('a[href]').forEach(__ahead), 2000));`,
	scrolled: `${ROUTER} addEventListener('scroll', () => document.querySelectorAll('a[href]').forEach(__ahead), { once: true, capture: true });`,
	absolute: `${ROUTER} const io = new IntersectionObserver((es) => es.forEach((x) => x.isIntersecting && __ahead(x.target))); document.querySelectorAll('a[href]').forEach((a) => io.observe(a));`,
	clicky: `${ROUTER} document.addEventListener('pointerdown', (e) => { const a = e.target.closest('a[href]'); if (a) __ahead(a); }); document.addEventListener('click', (e) => { if (!(e.target instanceof Element && e.target.closest('a'))) location.href = '/clicky/p29'; }); document.addEventListener('dragstart', () => { location.href = '/clicky/p29'; });`,
	hints: '',
	// Both fetch every link at load; once loaded, the sidebar is put at its end at once (jump), or, once every fetch
	// has been answered and the page has then worked 2.5 s without a break, smooth-scrolled there once, as a docs page scrolls its sidebar to its own entry (glide).
	jump: `${ROUTER} addEventListener('load', () => { document.querySelectorAll('a[href]').forEach(__ahead); const s = document.querySelector('aside'); s.style.scrollBehavior = 'auto'; s.scrollTop = s.scrollHeight; });`,
	glide: `${ROUTER} addEventListener('load', () => Promise.all([...document.querySelectorAll('a[href]')].map((a) => data(new URL(a.href).pathname))).then(() => setTimeout(() => { const until = performance.now() + 2500; while (performance.now() < until) {} document.querySelector('aside').scrollTop = 100000; })));`,
};

function page(mode: string, n: string, origin: string): string {
	const href = (i: number) => `${mode === 'absolute' ? origin : ''}/${mode}/p${i}`;
	const links = Array.from({ length: 30 }, (_, i) => `<li style="height:60px"><a href="${href(i)}">Page ${i}</a></li>`).join('');
	const hints = mode === 'hints' ? `<link rel="prefetch" href="/hints/p2"><script type="speculationrules">{"prefetch":[{"source":"list","urls":["/hints/p3"],"eagerness":"immediate"}]}</script>` : '';
	const box = mode === 'jump' || mode === 'glide' ? ' style="height:400px;overflow:auto;scroll-behavior:smooth"' : '';
	return `<!doctype html><html><head><title>${n}</title>${hints}</head><body><header><a href="/${mode}/p0">Home</a> <a href="/${mode}/p1">Docs</a></header><aside${box}><ul>${links}</ul></aside><main><h1>${n}</h1></main><script>${MODES[mode]}</script></body></html>`;
}

let browser: Browser;
let server: Server;
let origin: string;
let dir: string;
before(async () => {
	browser = await chromium.launch();
	dir = await mkdtemp(join(tmpdir(), 'mm-prefetch-'));
	server = createServer((req, res) => {
		const url = new URL(req.url ?? '/', 'http://x');
		const [, mode = '', name = ''] = url.pathname.split('/');
		if (!(mode in MODES)) return void res.writeHead(404).end();
		if (name.endsWith('.data')) return void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ title: name.slice(0, -5), pad: 'x'.repeat(2000) }));
		res.writeHead(200, { 'content-type': 'text/html' }).end(page(mode, name || 'start', `http://${req.headers.host}`));
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
	await browser.close();
	server.closeAllConnections();
	server.close();
	await rm(dir, { recursive: true, force: true });
});

test('a site that fetches a page when its link is hovered: hover fires, nothing at load or in view, the shape is learned and revisits are served from memory', async () => {
	const facts = await recordPrefetch(browser, origin, '/hover/p5', join(dir, 'hover'), { full: true, conditions: [] });
	assert.deepEqual(facts.shapes, ['{path}.data']);
	assert.equal(facts.triggers.load?.fired, 0);
	assert.equal(facts.triggers.viewport?.fired, 0);
	assert.ok(facts.triggers.hover && facts.triggers.hover.fired === facts.triggers.hover.tested && facts.triggers.hover.tested > 0, JSON.stringify(facts.triggers));
	assert.equal(facts.triggers.pointerdown, undefined, 'a press probe whose approach was already fetched by hover tells nothing');
	assert.equal(facts.fullLoads, false);
	assert.equal(facts.revisit?.refetched, false, JSON.stringify(facts.revisit));
	assert.equal(facts.prefetchedClick?.refetched, false, JSON.stringify(facts.prefetchedClick));
});

test('a site that fetches each link as it scrolls into view: viewport fires and the links on screen at load are fetched then', async () => {
	const facts = await recordPrefetch(browser, origin, '/viewport/p5', join(dir, 'viewport'), { full: true, conditions: [] });
	assert.ok(facts.triggers.viewport && facts.triggers.viewport.fired > 0, JSON.stringify(facts.triggers));
	assert.equal(facts.triggers.load?.fired, 0);
	assert.ok(facts.triggers.visible && facts.triggers.visible.fired > 0);
	assert.ok(facts.concurrency >= 2);
	assert.ok((facts.bytesBeforeClick ?? 0) > 0);
	// What is kept in the store is what convert reads: not the raw requests nor the bytes before the click, whose times and
	// sizes differ between visits. Read back, the recording holds the same concurrency.
	const files = await readdir(join(dir, 'viewport'));
	const kept = JSON.parse(await readFile(join(dir, 'viewport', files[0]!), 'utf8')) as Record<string, unknown>;
	assert.equal(kept.requests, undefined);
	assert.equal(kept.bytesBeforeClick, undefined);
	assert.equal(kept.concurrency, facts.concurrency);
	const again = await record(browser, origin, '/viewport/p5', join(dir, 'viewport'), { full: true, conditions: [] });
	// Read back, a recording is what it decides (keptOf): no count, target, byte or time it measured.
	assert.deepEqual(again, keptOf(facts), 'read back, not recorded again');
	assert.ok(Object.keys(again).every((k) => ['route', 'browser', 'fires', 'concurrency', 'revisit', 'conditions'].includes(k)), JSON.stringify(again));
	assert.ok('fires' in again && again.fires.viewport === true && again.fires.load === false, JSON.stringify(again));
});

test('which links are on screen at load is read once a smooth scroll the page asked for has ended, though it asked only after the network went quiet', async () => {
	const jump = await recordPrefetch(browser, origin, '/jump/p5', join(dir, 'jump'), { conditions: [] });
	const glide = await recordPrefetch(browser, origin, '/glide/p5', join(dir, 'glide'), { conditions: [] });
	// What fired at load counts only the links off screen when they were read.
	const offScreen = (f: typeof jump) => f.triggers.load?.targets.map((t) => t.split('/').at(-1));
	assert.ok(offScreen(jump)?.includes('p0') && !offScreen(jump)?.includes('p29'), JSON.stringify(jump.triggers));
	assert.deepEqual(offScreen(glide), offScreen(jump), 'the links off screen with the sidebar at its end');
});

test('the fetches in flight together are read on the probes: what the recorder set off between them, or the load, does not count', () => {
	const at = (phase: string, start: number, end?: number): PrefetchRequest => ({ path: `/p${start}.data`, type: 'fetch', phase, start, ...(end !== undefined ? { end } : {}), outcome: end === undefined ? 'pending' : 'completed' });
	const probe = [0, 1, 2, 3].map((i) => at('viewport /a', 100 + i, 200));
	// Between probes, the page's queue freeing a slot as an answer's headers came, before its body ended: one more in the log.
	const between = [...[0, 1, 2, 3].map((i) => at('between', 300 + i, 400)), at('between', 390, 450)];
	const load = [0, 1, 2, 3, 4, 5].map((i) => at('load', i, 50));
	const all = [...load, ...probe, ...between];
	assert.equal(probeConcurrency(all, all), 4);
	// Still open when its probe ended: counted to that moment.
	assert.equal(probeConcurrency([...probe, at('viewport /a', 150)], [...probe, at('viewport /a', 150)]), 5);
	assert.equal(probeConcurrency([at('hover /b', 500)], [at('hover /b', 500), at('hover /b', 520, 520)]), 1);
});

test('a site that fetches every link at load: load fires for links off screen too', async () => {
	const facts = await recordPrefetch(browser, origin, '/load/p5', join(dir, 'load'), { conditions: [] });
	assert.ok(facts.triggers.load && facts.triggers.load.fired === facts.triggers.load.tested, JSON.stringify(facts.triggers));
});

test('a site that fetches on a press: pointerdown fires where hover and focus do not', async () => {
	const facts = await recordPrefetch(browser, origin, '/press/p5', join(dir, 'press'), { full: true, conditions: [] });
	assert.equal(facts.triggers.hover?.fired, 0, JSON.stringify(facts.triggers));
	assert.equal(facts.triggers.focus?.fired, 0);
	assert.ok(facts.triggers.pointerdown && facts.triggers.pointerdown.fired > 0);
});

test('a site with plain links loads each page as a document and fetches nothing ahead', async () => {
	const facts = await recordPrefetch(browser, origin, '/none/p5', join(dir, 'none'), { full: true, conditions: [] });
	assert.equal(facts.fullLoads, true);
	for (const [trigger, e] of Object.entries(facts.triggers)) {
		assert.equal(e.fired, 0, trigger);
		assert.equal(e.bytes, 0, `${trigger}: the page's own document is not fetched ahead`);
	}
	assert.equal(facts.revisit?.refetched, true);
	assert.ok(facts.revisit!.afterMs! < 8000, `the revisit waited on requests of an unloaded document: ${facts.revisit!.afterMs} ms`);
});

test('a site that prefetches only on a fast connection: the conditions say on which networks it still does', async () => {
	const facts = await recordPrefetch(browser, origin, '/gated/p5', join(dir, 'gated'), { full: true, conditions: ['no-info', '4g', '3g', 'save-data'] });
	assert.equal(facts.conditions?.['4g']?.viewport, true, JSON.stringify(facts.conditions));
	assert.equal(facts.conditions?.['3g']?.viewport, false);
	assert.equal(facts.conditions?.['save-data']?.viewport, false);
	assert.equal(facts.conditions?.['no-info']?.viewport, false);
});

test('a recording is read back from its directory instead of recorded again', async () => {
	const first = await record(browser, origin, '/load/p5', join(dir, 'load'), { conditions: [] });
	const started = Date.now();
	const again = await record(browser, origin, '/load/p5', join(dir, 'load'), { conditions: [] });
	assert.deepEqual(again, 'triggers' in first ? keptOf(first) : first);
	assert.ok('fires' in again);
	assert.ok(Date.now() - started < 200);
});

test('a site that fetches every link on a timer after load is recorded as a timer, not as fetching in view', async () => {
	const facts = await recordPrefetch(browser, origin, '/idle/p5', join(dir, 'idle'), { conditions: [] });
	assert.ok(facts.triggers.timer && facts.triggers.timer.fired > 10, JSON.stringify(facts.triggers));
	assert.equal(facts.triggers.viewport?.fired ?? 0, 0, 'the scroll probes ran after the timer fetched everything, so nothing is left for them');
});

test('a site that fetches every link on the first scroll: the scroll fires for links it did not bring into view', async () => {
	const facts = await recordPrefetch(browser, origin, '/scrolled/p5', join(dir, 'scrolled'), { conditions: [] });
	assert.ok(facts.triggers.scroll && facts.triggers.scroll.fired > 0, JSON.stringify(facts.triggers));
	assert.equal(facts.triggers.timer?.fired, 0);
});

test('links written as absolute addresses are scrolled to and probed like relative ones', async () => {
	const facts = await recordPrefetch(browser, origin, '/absolute/p5', join(dir, 'absolute'), { conditions: [] });
	assert.ok(facts.triggers.viewport && facts.triggers.viewport.tested > 0 && facts.triggers.viewport.fired > 0, JSON.stringify(facts.triggers));
});

test('a press probe never activates anything: the drag a held press starts on a link, and the click it would send instead, are stopped', async () => {
	const facts = await recordPrefetch(browser, origin, '/clicky/p5', join(dir, 'clicky'), { full: true, conditions: [] });
	assert.equal(facts.pressActivated, undefined);
	assert.ok(facts.triggers.pointerdown && facts.triggers.pointerdown.fired > 0, JSON.stringify(facts.triggers));
	assert.ok(!(facts.requests ?? []).some((r) => r.path === '/clicky/p29' && r.type === 'document'), 'the page navigated on a press released off the link');
});

test('prefetch hints Chromium follows are seen as fetched at load, and nothing is left unobserved', async () => {
	const facts = await recordPrefetch(browser, origin, '/hints/p5', join(dir, 'hints'), { conditions: [] });
	assert.equal(facts.hints.links.length, 1);
	assert.equal(facts.hints.speculationRules.length, 1);
	assert.deepEqual(facts.triggers.load?.targets.length ?? 0, 0, 'the hinted pages are on screen at load: they count as visible');
	assert.ok((facts.requests ?? []).some((r) => r.path === '/hints/p2' && r.purpose?.includes('prefetch')), JSON.stringify((facts.requests ?? []).map((r) => r.path)));
	assert.ok((facts.requests ?? []).some((r) => r.path === '/hints/p3' && r.purpose?.includes('prefetch')));
	assert.equal(facts.unobserved, undefined);
});

test('one run under a condition never decides alone: the majority of three does, and disagreement is kept', () => {
	assert.deepEqual(agreed([{ viewport: false }, { viewport: true }, { viewport: true }]), { runs: 3, viewport: true, disagreed: ['viewport'] });
	assert.deepEqual(agreed([{ viewport: false }, { viewport: false }, { viewport: true }]), { runs: 3, viewport: false, disagreed: ['viewport'] });
	assert.deepEqual(agreed([{ error: 'x' }, { viewport: true }]), { runs: 2, viewport: true });
	assert.equal(agreed([{ error: 'x' }, { error: 'y' }]).error, 'x');
});

test('a prefetch recording of a page that answers the browser another status than its key is refused, never kept', async () => {
	const url = new URL('/gone/p0', origin).href;
	await assert.rejects(
		expectedStatus.run({ url, status: 200 }, () => recordPrefetch(browser, origin, '/gone/p0', join(dir, 'gone'))),
		/answered 404 to the browser and 200 to the request its recordings are keyed by/,
	);
});
