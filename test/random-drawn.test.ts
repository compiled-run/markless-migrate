import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { runCheck } from '../src/check/run.ts';
import { VIEWPORTS, type Failure } from '../src/check/types.ts';

let browser: Browser;
const servers: Server[] = [];
before(async () => {
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
	for (const s of servers) s.close();
});

function serve(body: string): Promise<string> {
	const server = createServer((req, res) => {
		if (new URL(req.url ?? '/', 'http://x').pathname !== '/') return void res.writeHead(404).end('not found');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(body);
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

// A nanoid-like token: 21 characters drawn from crypto.getRandomValues over A-Za-z0-9_-.
// `skip` bytes are drawn first and thrown away, so the port draws its token at another point of the seeded stream.
// `tokens` replace the draws, the nth draw writing the nth: `['']` writes no token, literals write the same ones every load.
const page = ({ skip = 0, tokens }: { skip?: number; tokens?: readonly string[] } = {}) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Scene</title></head><body><main><h1>Scene</h1>
<a id="lib" href="/">Browse libraries</a>
<button id="open" type="button">Libraries</button>
<section id="panel" aria-label="Libraries" hidden><a id="more" href="/">More libraries</a></section>
<script>
const ALPHABET = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';
let drawn = 0;
const draw = () => ${tokens === undefined ? `{ ${skip ? `crypto.getRandomValues(new Uint8Array(${skip}));` : ''} let id = ''; for (const b of crypto.getRandomValues(new Uint8Array(21))) id += ALPHABET[b & 63]; return id; }` : `${JSON.stringify(tokens)}[drawn++ % ${tokens.length}]`};
const link = (token) => 'https://libraries.example.com/?target=_scene&token=' + token + '&theme=light&version=2';
document.getElementById('lib').href = link(draw());
document.getElementById('open').addEventListener('click', () => {
	const id = draw();
	localStorage.setItem('scene-library', id);
	document.getElementById('more').href = link(id);
	document.getElementById('panel').hidden = false;
});
</script></main></body></html>`;

const desktop = [VIEWPORTS[0]!];
const check = (oldOrigin: string, newOrigin: string) => runCheck({ oldOrigin, newOrigin, routes: ['/'], viewports: desktop, browser, journeys: { maxJourneys: 10 } });
const open = (failures: readonly Failure[]) => failures.filter((f) => !f.accepted).map((f) => `${f.dimension}: ${f.check}: ${f.expected} | ${f.actual}`);

test('a token the original draws at random is compared by its shape: a port drawing its own at another point of the stream passes', async () => {
	const old = await serve(page());
	const port = await serve(page({ skip: 7 }));
	const route = (await check(old, port)).routes[0]!;
	assert.deepEqual(open(route.failures), []);
	assert.equal(route.ok, true);
});

test('a port that writes no token where the original draws one is red, in the page and in what a step stores', async () => {
	const old = await serve(page());
	const port = await serve(page({ tokens: [''] }));
	const failures = open((await check(old, port)).routes[0]!.failures);
	assert.ok(failures.some((f) => f.startsWith('rendered: accessibility tree') && f.includes('token=&')), failures.join('\n'));
	assert.ok(failures.some((f) => f.startsWith('behaviour: ') && f.includes('scene-library')), failures.join('\n'));
});

// Each fixed token has the drawn ones' shape, so only loading the port with the drawn seed as well tells it from a draw.
test('a port that writes fixed tokens where the original draws new ones per seed is red, in the page and in what a step stores', async () => {
	const old = await serve(page());
	const port = await serve(page({ tokens: ['V1StGXR8bZ5jdHi6BamyT', 'Uakgb2J5m9gx0JDMbcJqL'] }));
	const failures = open((await check(old, port)).routes[0]!.failures);
	assert.ok(failures.some((f) => f.startsWith('rendered: accessibility tree') && f.includes('token=V1StGXR8bZ5jdHi6BamyT')), failures.join('\n'));
	assert.ok(failures.some((f) => f.startsWith('behaviour: ') && f.includes('scene-library: (none) → "Uakgb2J5m9gx0JDMbcJqL"')), failures.join('\n'));
});
