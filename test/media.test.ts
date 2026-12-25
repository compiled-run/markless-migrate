import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { judgeMedia, type Picture } from '../src/check/media-compare.ts';
import { observeMedia } from '../src/check/media.ts';
import { checkNavigation } from '../src/check/nav-parity.ts';
import { runCheck } from '../src/check/run.ts';

const WEBM = readFileSync(new URL('../fixtures/media/red.webm', import.meta.url));
const png = (size: number) => {
	const p = new PNG({ width: size, height: size });
	for (let i = 0; i < p.data.length; i += 4) p.data.set([200, 40, 40, 255], i);
	return PNG.sync.write(p);
};
// Two files of one size that draw the same: which one a srcset picks shows in no screenshot or decoded size.
const SMALL = png(40);
const LARGE = (() => {
	const p = PNG.sync.read(SMALL);
	return PNG.sync.write(p, { filterType: 4 });
})();

type Answer = { status?: number; type: string; body: string | Buffer; wait?: number };
function serve(answer: (path: string, req: IncomingMessage) => Answer | undefined): Promise<{ server: Server; origin: string }> {
	return new Promise((done) => {
		const server = createServer((req, res) => {
			const a = answer(new URL(req.url ?? '/', 'http://x').pathname, req);
			if (!a) return void res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
			setTimeout(() => res.writeHead(a.status ?? 200, { 'content-type': a.type, 'cache-control': 'no-store' }).end(a.body), a.wait ?? 0);
		});
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});
}

// An avatar whose host fails for both pages, a video, and a picture whose srcset the original sizes to its small file; the port serves the video broken and sizes the picture so the large file is picked.
const page = (sizes: string) => `<!doctype html><html lang="en"><head><title>Team</title></head><body><main><h1>Team</h1><img src="/gone.png" alt="Avatar" width="40" height="40"><video src="/red.webm" preload="auto" muted width="160" height="90"></video><img srcset="/office-small.png 40w, /office-large.png 400w" sizes="${sizes}" alt="Office" width="40" height="40"></main></body></html>`;

test('a picture broken on both sides, a video the port cannot play and another file of a srcset are red', { timeout: 300_000 }, async () => {
	const files = (path: string) => (path === '/office-small.png' ? { type: 'image/png', body: SMALL } : path === '/office-large.png' ? { type: 'image/png', body: LARGE } : undefined);
	const old = await serve((path) => (path === '/' ? { type: 'text/html', body: page('40px') } : path === '/red.webm' ? { type: 'video/webm', body: WEBM } : files(path)));
	const next = await serve((path) => (path === '/' ? { type: 'text/html', body: page('400px') } : path === '/red.webm' ? { type: 'video/webm', body: 'not a video' } : files(path)));
	const browser = await chromium.launch();
	try {
		const route = (await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [{ name: 'desktop', width: 1280, height: 800, isMobile: false }], browser, journeys: { maxJourneys: 0, budgetMs: 1 }, media: true })).routes[0]!;
		const lines = route.failures.map((f) => `${f.check}: ${f.expected} / ${f.actual}`).join('\n');
		assert.ok(route.failures.some((f) => f.check === 'image #2 /office-small.png: the file its srcset picks (every picture loaded)' && f.expected === 'office-small.png' && f.actual === 'office-large.png'), lines);
		assert.ok(route.failures.some((f) => f.check === 'image #1 /gone.png (every picture loaded)' && /broken on both sides/.test(f.actual)), lines);
		assert.ok(route.failures.some((f) => f.check === 'embed #1 <video>' && /its source never loaded/.test(f.actual) && !/never loaded/.test(f.expected)), lines);
	} finally {
		await browser.close();
		old.server.close();
		next.server.close();
	}
});

// A list that asks for its next ten rows each time its end comes into view, `wait` ms away, sixty in all.
const feed = (wait: number) => `<!doctype html><html lang="en"><head><title>People</title></head><body><main><h1>People</h1><ul style="margin:0;padding:0"></ul><div id="end">&nbsp;</div></main><script>
const list = document.querySelector('ul'); let page = 0;
const more = async () => { if (page === 6) return; const n = page++; if (n) await fetch('/rows?page=' + n + '&wait=${wait}'); for (let i = 0; i < 10; i++) list.insertAdjacentHTML('beforeend', '<li style="height:90px"><img src="/p-' + (n * 10 + i) + '.png" alt="" width="40" height="40"></li>'); };
more().then(() => new IntersectionObserver((all) => all.some((e) => e.isIntersecting) && more()).observe(document.getElementById('end')));
</script></body></html>`;

test('a list that grows as its end is reached has the same pictures on both sides, however fast each side answers', { timeout: 300_000 }, async () => {
	const site = (wait: number) => serve((path) => {
		if (path === '/') return { type: 'text/html', body: feed(wait) };
		const at = /^\/p-(\d+)\.png$/.exec(path);
		return at ? { type: 'image/png', body: png(Number(at[1]) + 1) } : path === '/rows' ? { type: 'text/plain', body: 'ok', wait } : undefined;
	});
	const old = await site(0);
	const next = await site(250);
	const browser = await chromium.launch();
	try {
		const viewport = { name: 'desktop', width: 1280, height: 800, isMobile: false };
		const row = await observeMedia(browser, { old: defaultEnv(old.origin), new: defaultEnv(next.origin) }, '/', [viewport]);
		const { olds, next: pictures } = row.viewports[0]!;
		assert.equal(olds[0]!.length, 60);
		assert.equal(pictures.length, 60);
		assert.deepEqual(judgeMedia('/', row), []);
	} finally {
		await browser.close();
		old.server.close();
		next.server.close();
	}
});

test('judgeMedia: another file of the srcset, or another drawn size, is red; what the old page varies between its loads is not', () => {
	const pic = (src: string, width = 40, box = { x: 0, y: 0, width: 40, height: 40 }): Picture => ({ src, naturalWidth: width, naturalHeight: width, broken: false, picks: true, box });
	const row = (olds: Picture[][], next: Picture[]) => ({ viewports: [{ viewport: 'mobile', olds, next }] });
	assert.deepEqual(judgeMedia('/', row([[pic('/a-640.png')]], [pic('/a-640.png')])), []);
	assert.deepEqual(judgeMedia('/', row([[pic('/a-640.png')]], [pic('/a-1080.png')])).map((f) => `${f.check}: ${f.expected} / ${f.actual}`), ['image #1 /a-640.png: the file its srcset picks (every picture loaded): a-640.png / a-1080.png']);
	assert.deepEqual(judgeMedia('/', row([[pic('/a.png')]], [pic('/a.png', 40, { x: 0, y: 0, width: 80, height: 80 })])).map((f) => f.check), ['image #1 /a.png: drawn size (every picture loaded)']);
	assert.deepEqual(judgeMedia('/', row([[pic('/a.png')], [pic('/a.png', 40, { x: 0, y: 0, width: 80, height: 80 })]], [pic('/a.png', 40, { x: 0, y: 0, width: 80, height: 80 })])), []);
});

// After an in-place arrival the router's adopted picture does not decode (here the server answers it with no picture once the router has run, with a 200, so no request failed), while every line of the page reads as a fresh load's.
const doc = (body: string) => `<!doctype html><html lang="en"><head><title>Site</title><script src="/router.js" defer></script></head><body><header><nav><a href="/">Home</a> <a href="/about/">About</a></nav></header>${body}</body></html>`;
const PAGES: Record<string, string> = { '/': doc('<main><h1>Home</h1></main>'), '/about/': doc('<main><h1>About</h1><img src="/team.png" alt="" width="16" height="16"></main>') };
const ROUTER = `document.addEventListener('click', async (e) => { const a = e.target.closest('a[href]'); if (!a) return; e.preventDefault(); document.cookie = 'swapped=1; path=/'; history.pushState(null, '', a.href); const html = await (await fetch('/_markless/fragment' + new URL(a.href).pathname)).text(); const next = new DOMParser().parseFromString(html, 'text/html'); document.title = next.title; document.body.replaceChildren(...next.body.childNodes); });`;

test('a picture that does not load once the page is reached in place, though every line reads as a fresh load, is red', { timeout: 300_000 }, async () => {
	const site = await serve((path, req) => {
		const page = PAGES[path.replace(/^\/_markless\/fragment(?=\/)/, '')];
		if (page) return { type: 'text/html', body: page };
		if (path === '/router.js') return { type: 'text/javascript', body: ROUTER };
		if (path === '/team.png') return { type: 'image/png', body: /swapped=1/.test(req.headers.cookie ?? '') ? 'not a picture' : png(16) };
		return undefined;
	});
	const browser = await chromium.launch();
	try {
		const result = await checkNavigation(browser, defaultEnv(site.origin), ['/', '/about/'], { concurrency: 2, toggle: false });
		const dom = result.failures.find((f) => f.route === '/about/' && /: DOM$/.test(f.check));
		assert.ok(dom, result.failures.map((f) => `${f.route} ${f.check}: ${f.expected} / ${f.actual}`).join('\n'));
		assert.match(`${dom.expected}\n${dom.actual}`, /\{image broken\}/);
	} finally {
		await browser.close();
		site.server.close();
	}
});
