import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { checkNavigation, readServed } from '../src/check/nav-parity.ts';

// A header whose user menu opens from a link to the profile: with scripts a press opens the menu and goes nowhere.
const trigger = '<a id="menu" href="/profile" aria-haspopup="menu" aria-expanded="false">Ada</a>';
const page = (title: string, body: string) => `<!doctype html><html lang="en"><head><title>${title}</title></head><body><header>${trigger}</header><main><h1>${title}</h1>${body}</main><script>
document.getElementById('menu').addEventListener('click', (event) => { event.preventDefault(); event.currentTarget.setAttribute('aria-expanded', 'true'); });
</script></body></html>`;
const PAGES: Record<string, string> = {
	'/': page('Home', '<p>Welcome</p>'),
	'/news': page('News', '<a href="/profile">Your profile</a>'),
	'/profile': page('Profile', '<p>Joined in May</p>'),
};

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch({ ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
	server = createServer((req, res) => {
		const html = PAGES[req.url ?? '/'];
		res.writeHead(html ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(html ?? '');
	});
	origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

test('a link that says it opens a menu is no way to its address', () => {
	const known = new Set(Object.keys(PAGES));
	assert.deepEqual(readServed('/', PAGES['/']!, origin, known).links, []);
	assert.deepEqual(readServed('/news', PAGES['/news']!, origin, known).links, ['/profile']);
	assert.deepEqual(readServed('/', PAGES['/']!.replace('aria-haspopup="menu"', 'aria-haspopup="false"'), origin, known).links, ['/profile']);
});

for (const from of ['/', '/news']) {
	test(`the page behind a user menu's link is reached from ${from} by a link that goes there`, async () => {
		const result = await checkNavigation(browser, defaultEnv(origin), [from, '/profile'], { only: ['/profile'], routes: [from, '/profile'], toggle: false, concurrency: 1 });
		assert.ok(result.pairs.some((p) => p.from === from && p.to === '/profile'), JSON.stringify(result.pairs));
		assert.deepEqual(result.pairs.map((p) => p.error).filter(Boolean), []);
		assert.deepEqual(result.failures.map((f) => [f.check, f.actual]), []);
	});
}
