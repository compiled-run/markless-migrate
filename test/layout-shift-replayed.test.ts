import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { compareJourneys } from '../src/check/journeys-compare.ts';
import { replayAll, type Journey } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A list that gives way to one centred line `wait` ms after the press: the same move on every page, inside Chrome's 500 ms window or outside it.
const page = (wait: number) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Users</title></head><body style="margin:0">
<main style="display:flex;flex-direction:column;align-items:center"><button type="button" onclick="setTimeout(() => { document.querySelector('ul').outerHTML = '<p>No users found</p>'; }, ${wait})">Search</button>
<ul style="width:1000px;height:300px;margin:0;padding:0;list-style:none"><li>Ada</li></ul><footer style="width:1200px;height:200px">Footer</footer></main></body></html>`;

let browser: Browser;
const servers: Server[] = [];
const served = (wait: number) => new Promise<string>((done) => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(page(wait)));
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

test('a step whose only shift falls inside the input window keeps it, so the same shift outside it on the new page is no difference', async () => {
	const press: Journey = { name: 'click button "Search"', steps: [{ action: 'click', target: { role: 'button', name: 'Search', nth: 0 } }] } as unknown as Journey;
	const run = async (wait: number) => replayAll(browser, defaultEnv(await served(wait)), '/', VIEWPORTS[0]!, [press]);
	const [soon, again, late] = [await run(60), await run(60), await run(700)];
	const kept = soon[0]![0]!.reaction!.shift;
	assert.ok(kept && kept.score === 0 && kept.invited! > 0.02, `kept: ${JSON.stringify(kept)}`);
	assert.ok(late[0]![0]!.reaction!.shift!.score > 0.02, `late: ${JSON.stringify(late[0]![0]!.reaction!.shift)}`);
	const found = compareJourneys('/', [soon, again], [press], late).filter((f) => /layout/.test(f.actual));
	assert.deepEqual(found.map((f) => f.actual), []);
});
