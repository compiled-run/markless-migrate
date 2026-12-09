// A check reading the original's dataset observes live each route the dataset lacks, as a check without one does, and says
// which: a later production records them.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openOriginal } from '../src/data/original/read.ts';
import { produceOriginal } from '../src/data/original/run-produce.ts';
import { commitDataset } from '../src/data/original/store.ts';
import { originalConditions, runCheck } from '../src/check/run.ts';
import { VIEWPORTS } from '../src/check/types.ts';

const page = (title: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title></head><body><main><h1>${title}</h1><button aria-pressed="false" onclick="this.setAttribute('aria-pressed', this.getAttribute('aria-pressed') === 'true' ? 'false' : 'true')">Bold</button></main></body></html>`;

function serve(): Promise<{ server: Server; origin: string }> {
	return new Promise((done) => {
		const server = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(page(req.url === '/b' ? 'Second' : 'First')));
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});
}

test('a route the dataset lacks is observed live and listed, and the route it holds is read from it', { timeout: 600_000 }, async () => {
	const [old, next] = await Promise.all([serve(), serve()]);
	const dir = await mkdtemp(join(tmpdir(), 'mm-fallback-'));
	try {
		const options = { oldOrigin: old.origin, newOrigin: next.origin, viewports: [VIEWPORTS[0]!], journeys: { budgetMs: 60_000 } };
		await produceOriginal({ oldOrigin: old.origin, site: 'fixture', originalId: 'a'.repeat(64), routes: ['/a'], conditions: originalConditions(options), survey: [], out: dir, concurrency: 1, webkit: false });
		await commitDataset(dir);
		const missed: string[] = [];
		const report = await runCheck({ ...options, routes: ['/a', '/b'], original: await openOriginal(dir), onDatasetMiss: (route) => void missed.push(route) });
		assert.deepEqual(missed, ['/b']);
		assert.deepEqual(report.routes.map((r) => r.route).sort(), ['/a', '/b']);
		const unchecked = report.routes.flatMap((r) => r.failures.filter((f) => /not in the original dataset/.test(`${f.actual} ${f.check}`)).map((f) => `${r.route}: ${f.actual}`));
		assert.deepEqual(unchecked, []);
		assert.ok(report.routes.every((r) => r.ok), JSON.stringify(report.routes.map((r) => [r.route, r.failures.map((f) => f.check)])));
	} finally {
		old.server.close();
		next.server.close();
		await rm(dir, { recursive: true, force: true });
	}
});
