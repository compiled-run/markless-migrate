import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { judgeControlParity, type Use } from '../src/check/control-parity-compare.ts';
import { observeControlParity, type OldHalf } from '../src/check/control-parity.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A code field that ends as `text` whatever is typed.
const page = (text: string) => `<!doctype html><html lang="en"><head><title>Code</title></head><body><main><form onsubmit="return false"><label>Code <input name="code" onchange="this.value='${text}'" onblur="this.value='${text}'"></label></form></main></body></html>`;

let browser: Browser;
const servers: Server[] = [];
const serve = (text: string) => new Promise<string>((done) => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page(text)));
	servers.push(server);
	server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
});
before(async () => {
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

// The original's first two uses end as May285 by chance; asked again it ends as `later`.
const byChance: OldHalf = { read: (_width, _sample, observe) => observe(), use: async (_key, _engine, observe) => {
	const use: Use = await observe();
	return use.field ? { ...use, field: { ...use.field, value: 'May285' } } : use;
} };
async function found(later: string, port: string) {
	const row = await observeControlParity(browser, { old: defaultEnv(await serve(later)), new: defaultEnv(await serve(port)) }, '/', VIEWPORTS[0]!, { widths: [1280], maxInputs: 1, budgetMs: 60_000 }, byChance);
	return judgeControlParity('/', row).failures.filter((f) => f.check === 'field input: value').map((f) => f.actual);
}

test('a text the original ends a field as at another time is no difference; one it never ends as is', async () => {
	assert.deepEqual(await found('May282', 'May282'), []);
	assert.deepEqual(await found('May285', 'May282'), ['"May282"']);
});
