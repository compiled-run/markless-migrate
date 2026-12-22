import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { observeControlParity } from '../src/check/control-parity.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// Twelve links that grow in one after another over four seconds, each hidden until its turn.
const PAGE = `<!doctype html><html lang="en"><head><title>Wall</title><style>
@keyframes grow { from { transform: scale(0) rotate(12deg) } } ul { display: flex; flex-wrap: wrap; gap: 16px; padding: 0; list-style: none } li { animation: grow 1s ease backwards } a { display: block; width: 96px; height: 96px; background: rgb(90, 60, 200) }
</style></head><body><main><h1>Wall</h1><ul>${Array.from({ length: 12 }, (_, i) => `<li style="animation-delay:${i * 0.27}s"><a href="/${i}" aria-label="Logo ${i}"></a></li>`).join('')}</ul></main></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
	origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

test('controls that come in one after another are measured once they have come in, at every width', async () => {
	// Motion allowed, as a page that asks for it plays it; no uses, only what each width shows.
	const env = { ...defaultEnv(origin), reducedMotion: 'no-preference' as const };
	const row = await observeControlParity(browser, { old: env, new: env }, '/', VIEWPORTS[0]!, { budgetMs: 0 });
	assert.ok(row.reads.length > 1);
	for (const read of row.reads) for (const list of [read.a.list, read.b!.list, read.n!.list]) {
		const logos = list.filter((c) => c.name.startsWith('Logo'));
		assert.deepEqual(logos.map((c) => `${Math.round(c.box.w)}`), Array.from({ length: 12 }, () => '96'), `${read.width} px`);
	}
});
