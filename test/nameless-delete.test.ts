import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { isDestructive } from '../src/check/destructive.ts';
import { runCheck, stepsDone } from '../src/check/run.ts';
import { VIEWPORTS } from '../src/check/types.ts';

interface App {
	readonly server: Server;
	readonly origin: string;
	/** The route's steps running at each delete that reached the server. */
	readonly deletes: string[];
}

// An account with a button that is an icon alone: what it does is only in the value it submits. The next page load has the row again, as after a restore, so every stage meets the button.
function app(): Promise<App> {
	const deletes: string[] = [];
	let gone = false;
	const server = createServer((req, res) => {
		const url = new URL(req.url ?? '/', 'http://x');
		if (req.method === 'POST') {
			gone = true;
			deletes.push(/running: (.*)\)$/.exec(stepsDone('/'))?.[1] ?? '');
			return void res.writeHead(303, { location: '/' }).end();
		}
		if (url.pathname !== '/') return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
		const row = !gone
			? '<li>Ada <form method="post" action="/"><button name="intent" value="delete-connection" style="width:40px;height:40px"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M2 2l12 12M14 2L2 14" stroke="black"/></svg></button></form></li>'
			: '<li>Nobody</li>';
		gone = false;
		res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><title>Accounts</title><main><h1>Accounts</h1><ul>${row}</ul><button onclick="document.querySelector('h1').textContent += '!'">Wave</button></main>`);
	});
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, deletes })));
}

let browser: Browser;
const opened: App[] = [];
before(async () => {
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
	for (const a of opened) {
		a.server.closeAllConnections();
		a.server.close();
	}
});

test('a control without a name is judged by what it submits, one with a name by its name', () => {
	assert.ok(isDestructive({ name: '', sends: 'delete-connection' }));
	assert.ok(isDestructive({ name: 'Delete note' }));
	assert.ok(!isDestructive({ name: '', sends: 'save' }));
	assert.ok(!isDestructive({ name: '' }));
	assert.ok(!isDestructive({ name: 'Clear the filter', sends: 'remove-filter' }));
});

test('a delete button that is an icon alone is pressed only in the steps that delete, after every other stage', async () => {
	const [old, next] = await Promise.all([app(), app()]);
	opened.push(old, next);
	const report = await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [VIEWPORTS[0]!], browser, concurrency: 1, motion: {}, probes: {}, controls: {}, behaviours: true });
	const route = report.routes[0]!;
	assert.deepEqual(route.failures.map((f) => `${f.check}: ${f.actual}`), []);
	assert.ok(old.deletes.length > 0 && next.deletes.length > 0, 'it is pressed for real');
	assert.deepEqual([...new Set([...old.deletes, ...next.deletes])], ['journeys, session-ending replays'], 'no other stage presses it');
	assert.ok(route.controlParity?.heldBack?.length, `control parity says what it left: ${JSON.stringify(route.controlParity)}`);
	assert.ok(route.probes?.controls.some((c) => c.state.startsWith('left alone')), `the probes say what they left: ${JSON.stringify(route.probes?.controls)}`);
});
