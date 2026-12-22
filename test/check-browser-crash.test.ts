// check, its own browser dying partway through the routes: the route it died under is checked once more on a new
// browser, and the routes after it are checked as if nothing happened. The same for WebKit, which the taps on an iPhone
// run in: launched once for the whole run, it would stop every route after the one it died under.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { killTree } from '../src/check/close-on-exit.ts';
import { runCheck } from '../src/check/run.ts';
import { VIEWPORTS } from '../src/check/types.ts';

const page = (title: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title></head><body><main><h1>${title}</h1><button type="button" onclick="this.nextElementSibling.hidden=!this.nextElementSibling.hidden">More</button><p hidden>The rest</p></main></body></html>`;
const ROUTES = ['/a', '/once', '/b'];

/** Kills every Chromium this test process launched, as a crash or the kernel would. */
function killBrowsers(): void {
	for (const row of execFileSync('ps', ['-A', '-o', 'pid=,ppid=,command='], { encoding: 'utf8' }).trim().split('\n')) {
		const [pid, ppid, ...command] = row.trim().split(/\s+/);
		if (Number(ppid) === process.pid && /chrom/i.test(command.join(' '))) process.kill(Number(pid), 'SIGKILL');
	}
}

/** Kills the WebKit this test process launched (Playwright starts it through a script). */
function killWebkit(): void {
	for (const row of execFileSync('ps', ['-A', '-o', 'pid=,ppid=,command='], { encoding: 'utf8' }).trim().split('\n')) {
		const [pid, ppid, ...command] = row.trim().split(/\s+/);
		if (Number(ppid) === process.pid && /webkit/i.test(command.join(' '))) killTree(Number(pid));
	}
}

const servers: Server[] = [];
const serve = (onPage: (path: string, browser: boolean, iphone: boolean) => void = () => {}): Promise<Server> => {
	const server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		onPage(path, /HeadlessChrome|Chrome\//.test(req.headers['user-agent'] ?? ''), /iPhone/.test(req.headers['user-agent'] ?? ''));
		const known = ROUTES.includes(path);
		res.writeHead(known ? 200 : 404, { 'content-type': 'text/html' }).end(known ? page(path) : page('Not found'));
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
};
const origin = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
after(() => {
	for (const s of servers) s.close();
});

test("the check's browser dying under a route is launched again: that route is checked once more and the rest as usual", async () => {
	let killed = 0;
	const old = await serve();
	const next = await serve((path, browser) => {
		if (browser && path === '/once' && !killed++) killBrowsers();
	});
	const report = await runCheck({ oldOrigin: origin(old), newOrigin: origin(next), routes: ROUTES, viewports: [VIEWPORTS[0]!], concurrency: 1, journeys: { maxJourneys: 5 } });
	assert.equal(killed > 0, true, 'the browser was killed under /once');
	for (const route of ROUTES) {
		const result = report.routes.find((r) => r.route === route)!;
		assert.ok(!result.failures.some((f) => /stopped|has been closed/.test(f.actual ?? '')), `${route} was checked to the end: ${JSON.stringify(result.failures.map((f) => f.actual))}`);
	}
});

test('WebKit dying under a route is launched again too: that route is checked once more and the rest are tapped as usual', async () => {
	let killed = 0;
	const tapped = new Set<string>();
	const old = await serve();
	const next = await serve((path, _browser, iphone) => {
		if (iphone) tapped.add(path);
		if (iphone && path === '/once' && !killed++) killWebkit();
	});
	const report = await runCheck({ oldOrigin: origin(old), newOrigin: origin(next), routes: ROUTES, viewports: [VIEWPORTS[0]!], concurrency: 1, journeys: { maxJourneys: 5 }, touch: { profiles: ['iphone'] } });
	assert.equal(killed > 1, true, 'WebKit was killed under /once, and /once was opened in it again');
	for (const route of ROUTES) {
		const result = report.routes.find((r) => r.route === route)!;
		assert.ok(!result.failures.some((f) => /stopped|has been closed/.test(f.actual ?? '')), `${route} was checked to the end: ${JSON.stringify(result.failures.map((f) => f.actual))}`);
		assert.ok(tapped.has(route), `${route} was opened on the iPhone`);
	}
});
