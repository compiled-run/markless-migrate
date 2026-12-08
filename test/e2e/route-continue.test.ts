// A route too slow for one time limit continues instead of starting over (--continue-dir): each part keeps what it finished
// and the next part does only what is left, until the route has a full verdict. Seeded: the page carries a real defect (the
// corpus's combobox whose clear button no longer clears), and the route, checked in parts, gives the rows and the report
// one check with no limit gives, the defect among them; every part before the last reports the route as continuing, never passed.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { MemoryObservations, routeKey, type Observed } from '../../src/data/observations.ts';
import { judgeObserved } from '../../src/check/judge.ts';
import { jsonReport } from '../../src/check/report-judge.ts';
import { CONTINUES, runCheck, type CheckOptions } from '../../src/check/run.ts';
import type { RouteResult } from '../../src/check/types.ts';
import { CASES, ORIGINAL } from '../corpus/site.ts';

const servers: Server[] = [];
after(() => {
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

function serve(pages: Record<string, string>): Promise<string> {
	const server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		const body = path === '/' ? pages['/docs'] : pages[path];
		if (body === undefined) return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(body);
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

const c = CASES['combobox-clear']!;
const origins = Promise.all([serve(ORIGINAL), serve({ ...ORIGINAL, [c.route]: c.mutant })]);
const key = routeKey({ route: c.route, kind: 'page' });

/** What a route's rows observed, in the order the judge asked: each stage and the request it was asked with. */
const asked = (observed: Observed) => (observed.routes.get(key) ?? []).filter((r) => !['timing', 'continued', 'deadline'].includes(r.stage)).map((r) => `${r.stage} ${r.req}`);
/** The route's verdict as a report shows it, without how long it took or in how many parts. */
const verdict = (r: RouteResult) => ({ ok: r.ok, dimensions: r.dimensions, failures: r.failures.map((f) => `${f.dimension}: ${f.check}${f.viewport ? ` (${f.viewport})` : ''}`).sort() });

test('a route too slow for one limit finishes across parts with the rows and the verdict of a check with no limit', async () => {
	const [oldOrigin, newOrigin] = await origins;
	const dir = await mkdtemp(join(tmpdir(), 'route-continue-'));
	try {
		const base: CheckOptions = { oldOrigin, newOrigin, routes: [c.route], probes: {}, motion: {}, responsiveness: {} };
		const whole = new MemoryObservations();
		const began = Date.now();
		const unlimited = (await runCheck({ ...base, observations: whole })).routes[0]!;
		const tookMs = Date.now() - began;
		assert.ok(!unlimited.infrastructure, JSON.stringify(unlimited.infrastructure));
		assert.ok(unlimited.failures.some((f) => f.dimension === 'behaviour'), 'the seeded defect is found with no limit');
		// A limit a third of what the route takes: it cannot finish in one part.
		const limitMs = Math.ceil(tookMs / 3);
		const parts: RouteResult[] = [];
		let observations = new MemoryObservations();
		let report: Awaited<ReturnType<typeof runCheck>> | undefined;
		for (let part = 1; part <= 12; part++) {
			observations = new MemoryObservations();
			report = await runCheck({ ...base, timeoutMs: limitMs, continueDir: { dir, batch: 2 }, observations });
			const result = report.routes[0]!;
			parts.push(result);
			if (result.infrastructure?.cause !== CONTINUES) break;
			assert.equal(result.ok, false, `part ${part} is not passed while stages remain`);
			assert.match(result.infrastructure.message ?? '', /^continues in a later part: part \d+ stopped at its \d+ s limit/);
		}
		const last = parts.at(-1)!;
		assert.ok(parts.length >= 2, `the route needed more than one part (limit ${limitMs} ms of the ${tookMs} ms it takes)`);
		assert.ok(!last.infrastructure, `the last part gave a full verdict: ${JSON.stringify(last.infrastructure)}`);
		assert.equal(last.continued?.parts.length, parts.length, 'the verdict names each part');
		assert.ok(last.continued!.parts.slice(0, -1).every((p) => p.ended === 'limit' && p.rows + p.units > 0), 'each part before the last kept work of its own');
		// The same stages asked with the same requests, and the same verdict, the seeded defect in it.
		assert.deepEqual(asked(observations.read()), asked(whole.read()));
		assert.deepEqual(verdict(last), verdict(unlimited));
		// The last part's rows judge back to its own report, as every check's do.
		assert.equal(JSON.stringify(jsonReport(await judgeObserved(observations.read())), null, '\t'), JSON.stringify(jsonReport(report!), null, '\t'));
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
