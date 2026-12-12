import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { explore } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A share field that shows a link to copy (read-only) beside a field a visitor types into.
const page = `<!doctype html><html lang="en"><head><title>Share</title></head><body><main><h1>Share</h1>
<label>Your name <input id="name" value="Ada"></label><input id="link" readonly value="https://example.com/#room=1"></main></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page));
	origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

test('a read-only field gets no typing journey: it is covered, not left unexercised; the field beside it is still typed into', async () => {
	const explored = await explore(browser, defaultEnv(origin), '/', VIEWPORTS[0]!);
	const link = explored.elements.find((e) => e.element === 'textbox');
	assert.ok(link, JSON.stringify(explored.elements.map((e) => e.element)));
	assert.ok(link.by && !link.reason, JSON.stringify(link));
	assert.ok(!explored.journeys.some((j) => j.steps.some((s) => s.action === 'fill' && s.target.name === '')), 'nothing is typed into the read-only field');
	assert.ok(explored.journeys.some((j) => j.steps.some((s) => s.action === 'fill' && s.target.name === 'Your name')));
});
