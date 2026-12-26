import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { judgeScroll } from '../src/check/scroll-motion-compare.ts';
import { observeScroll } from '../src/check/scroll-motion.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A page that draws its last line anew once its end is reached (`replaced`) or keeps it (`kept`), and one whose line fades there.
const page = (what: string) => `<!doctype html><html lang="en"><head><title>Long</title></head><body><main style="min-height: 3000px"><h1>Long page</h1></main><p class="end">The end</p><script>
const end = document.querySelector('.end');
addEventListener('scroll', () => { if (scrollY + innerHeight < document.documentElement.scrollHeight - 5) return;
if ('${what}' === 'replaced' && end.isConnected) end.replaceWith(end.cloneNode(true)); if ('${what}' === 'fades') end.style.opacity = '0'; });
</script></body></html>`;

let browser: Browser;
let server: Server;
let port: number;
before(async () => {
	browser = await chromium.launch({ ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
	server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(req.headers.host!.startsWith('localhost') ? old : 'kept')));
	port = await new Promise((done) => server.listen(0, () => done((server.address() as AddressInfo).port)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

let old = '';
const failures = async (what: string) => {
	old = what;
	const row = await observeScroll(browser, { old: defaultEnv(`http://localhost:${port}`), new: defaultEnv(`http://127.0.0.1:${port}`) }, '/', [VIEWPORTS[0]!]);
	return judgeScroll('/', row);
};

test('an element the old page draws anew as its end is reached has not faded out', async () => {
	assert.deepEqual(await failures('replaced'), []);
});

test('an element the old page fades as its end is reached, and the new one leaves, is a difference', async () => {
	assert.equal((await failures('fades')).length, 1);
});
