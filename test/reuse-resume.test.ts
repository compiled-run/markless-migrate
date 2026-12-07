import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { LAUNCH } from '../src/check/browser.ts';
import { runCheck } from '../src/check/run.ts';
import { VIEWPORTS, type RouteResult } from '../src/check/types.ts';

let browser: Browser;
const servers: Server[] = [];
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

function serve(seen: string[]): Promise<string> {
	const server = createServer((req, res) => {
		seen.push(req.url ?? '/');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>A</title></head><body><main><h1>A</h1><button>Go</button></main></body></html>');
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

test("a route an earlier run finished but whose run stopped before its own stages is taken as checked, not checked again, and reported with the run's own stages", async () => {
	const oldSeen: string[] = [];
	const newSeen: string[] = [];
	const [oldOrigin, newOrigin] = await Promise.all([serve(oldSeen), serve(newSeen)]);
	const finished: RouteResult = { route: '/a', ok: false, dimensions: {} as RouteResult['dimensions'], failures: [{ route: '/a', dimension: 'behaviour', check: 'kept from the stopped run', expected: 'old: x', actual: 'new: y', hint: '' }], weight: { old: {} as never, new: {} as never }, visualDiffs: [], shots: [] };
	const done: string[] = [];
	const report = await runCheck({ oldOrigin, newOrigin, routes: ['/a'], viewports: [VIEWPORTS[0]!], browser, concurrency: 1, resumed: new Map([['/a', finished]]), onRoute: (r) => void done.push(r.route) });
	const route = report.routes.find((r) => r.route === '/a');
	assert.ok(route?.failures.some((f) => f.check === 'kept from the stopped run'), JSON.stringify(route?.failures.map((f) => f.check)));
	assert.deepEqual(done, ['/a']);
	assert.ok(!newSeen.includes('/a') || newSeen.filter((u) => u === '/a').length < 3, `the new page was loaded for its check again: ${newSeen.join(', ')}`);
});
