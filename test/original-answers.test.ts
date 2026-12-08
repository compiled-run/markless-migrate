// The producer marks a route's journeys live when any step made a request. With the original's build facts, a check reads
// them from the dataset unless a step wrote, asked with another method than GET, or asked for a path the build computes per
// request: the rows are the same as when they are observed live, and a defect on the new side is still caught.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildFacts, changingStep } from '../src/data/original/answers.ts';
import { openOriginal } from '../src/data/original/read.ts';
import { produceOriginal } from '../src/data/original/run-produce.ts';
import { commitDataset } from '../src/data/original/store.ts';
import type { StepResult } from '../src/check/journeys.ts';
import { originalConditions, runCheck, type CheckOptions } from '../src/check/run.ts';
import { VIEWPORTS } from '../src/check/types.ts';

const step = (requests: string[], extra: Partial<StepResult> = {}): StepResult => ({ url: '/', added: [], removed: [], requests, errors: [], announcements: [], focus: 'body', navigated: false, ...extra });

test('a step keeps its journeys live only for a write, a request not a GET, or a GET the build computes per request', () => {
	const facts = buildFacts({ fixed: ['/r/list.json'] });
	assert.equal(changingStep(step(['GET /r/list.json']), facts), undefined);
	assert.equal(changingStep(step(['GET /r/list.json?page']), facts), undefined);
	assert.equal(changingStep(step([]), facts), undefined);
	assert.match(changingStep(step(['GET /api/search?query']), facts) ?? '', /computes per request/);
	assert.match(changingStep(step(['POST /r/list.json {name}']), facts) ?? '', /asks POST/);
	assert.match(changingStep(step([], { writes: [{ line: 'POST /save', reason: 'POST request', sent: false }] }), facts) ?? '', /writes/);
	assert.match(changingStep(step([], { door: true }), facts) ?? '', /front door/);
	assert.throws(() => buildFacts({ fixed: 'no' }), /expected/);
});

test('the old server writes the paths its build answers with a fixed output once it listens', { timeout: 60_000 }, async () => {
	const dir = await mkdtemp(join(tmpdir(), 'mm-build-facts-'));
	try {
		await mkdir(join(dir, '.next'));
		await mkdir(join(dir, 'public', 'r'), { recursive: true });
		const routes = { '/docs': { initialRevalidateSeconds: false }, '/r/list.json': { initialRevalidateSeconds: false }, '/news': { initialRevalidateSeconds: 60 } };
		await writeFile(join(dir, '.next', 'prerender-manifest.json'), JSON.stringify({ routes }));
		await writeFile(join(dir, 'public', 'r', 'theme.css'), 'body{}');
		const out = join(dir, 'facts.json');
		const recorder = fileURLToPath(new URL('../src/check/build-facts.cjs', import.meta.url));
		const script = "const s=require('node:http').createServer();s.listen(0,'127.0.0.1',()=>s.close())";
		await new Promise<void>((done, fail) => execFile(process.execPath, ['--require', recorder, '-e', script], { cwd: dir, env: { ...process.env, MARKLESS_MIGRATE_BUILD_FACTS: out } }, (error) => (error ? fail(error) : done())));
		// A route that revalidates can answer otherwise later, so it is not fixed.
		assert.deepEqual(JSON.parse(await readFile(out, 'utf8')), { fixed: ['/docs', '/r/list.json', '/r/theme.css'] });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

// /a's button shows a list the build serves as a file; /c's shows what a handler computes for the request.
const page = (route: string, broken: boolean) => {
	const url = route === '/a' ? '/r/list.json' : '/api/now';
	const show = broken ? '' : "document.querySelector('output').textContent = await r.text();";
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${route}</title></head><body><main><h1>${route}</h1><button onclick="(async () => { const r = await fetch('${url}'); ${show} })()">Load</button><output></output></main></body></html>`;
};

function serve(broken = false): Promise<{ server: Server; origin: string; asked: string[] }> {
	const asked: string[] = [];
	return new Promise((done) => {
		const server = createServer((req, res) => {
			asked.push(req.url ?? '');
			if (req.url === '/r/list.json') return res.writeHead(200, { 'content-type': 'application/json' }).end('["one","two"]');
			if (req.url === '/api/now') return res.writeHead(200, { 'content-type': 'text/plain' }).end('fixed answer');
			res.writeHead(200, { 'content-type': 'text/html' }).end(page(req.url ?? '/', broken));
		});
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked }));
	});
}

const rows = (report: Awaited<ReturnType<typeof runCheck>>) => report.routes.map((r) => ({ route: r.route, ok: r.ok, failures: r.failures.map((f) => [f.dimension, f.check, f.viewport, f.expected, f.actual]) }));
const exploredOld = (report: Awaited<ReturnType<typeof runCheck>>) => report.routes.filter((r) => r.timing?.steps.some((s) => s.name === 'explore old')).map((r) => r.route).sort();

test('journeys that read only fixed outputs come from the dataset with the same rows; one that asks a computed path stays live', { timeout: 900_000 }, async () => {
	const [old, next, broken] = await Promise.all([serve(), serve(), serve(true)]);
	const dir = await mkdtemp(join(tmpdir(), 'mm-answers-'));
	try {
		const options = { oldOrigin: old.origin, newOrigin: next.origin, viewports: [VIEWPORTS[0]!], journeys: { budgetMs: 60_000 } } satisfies Partial<CheckOptions>;
		await produceOriginal({ oldOrigin: old.origin, site: 'fixture', originalId: 'a'.repeat(64), routes: ['/a', '/c'], conditions: originalConditions(options), survey: [], out: dir, concurrency: 1, webkit: false });
		await commitDataset(dir);
		const original = await openOriginal(dir);
		// The producer marks both live: each journey made a request.
		assert.ok(['/a', '/c'].every((r) => original.row<{ live?: { journeys?: true } }>('routes', r, r).live?.journeys));
		const originalBuild = buildFacts({ fixed: ['/r/list.json'] });
		const routes = ['/a', '/c'];

		const live = await runCheck({ ...options, routes, original });
		assert.deepEqual(exploredOld(live), ['/a', '/c']);
		old.asked.length = 0;
		const read = await runCheck({ ...options, routes, original, originalBuild });
		assert.deepEqual(exploredOld(read), ['/c']);
		assert.ok(!old.asked.includes('/r/list.json'), `the original was asked for /a's list: ${old.asked.join(' ')}`);
		assert.ok(old.asked.includes('/api/now'), "the computed path is asked live");
		assert.deepEqual(rows(read), rows(live));
		assert.ok(read.routes.every((r) => r.ok), JSON.stringify(rows(read)));

		// The seeded defect: the port's button fetches the list but never shows it.
		const caught = await runCheck({ ...options, newOrigin: broken.origin, routes: ['/a'], original, originalBuild });
		assert.deepEqual(exploredOld(caught), []);
		assert.ok(caught.routes[0]!.failures.some((f) => f.dimension === 'behaviour' && /Load/.test(f.check)), JSON.stringify(rows(caught)));
	} finally {
		for (const s of [old, next, broken]) s.server.close();
		await rm(dir, { recursive: true, force: true });
	}
});
