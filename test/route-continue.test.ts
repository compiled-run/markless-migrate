// A route stopped at its time limit continues (continuation.ts): its finished stages and units of work are kept while its check
// runs, a later part takes them back, and the run's report lists the route as continuing, then done, never passed meanwhile.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Producers } from '../src/data/rows.ts';
import { CONTINUES, continuing, Continuation, hasContinuation, latestParts } from '../src/check/continuation.ts';
import { counts, render, shardJobs, soFar, type Route } from '../scripts/check-report.ts';
import { CONTINUE_ROUND, CONTINUED_SHARD, continuedRoutes, joinKept } from '../scripts/check-shards.ts';

const withDir = async (work: (dir: string) => Promise<void>) => {
	const dir = await mkdtemp(join(tmpdir(), 'route-continue-'));
	try {
		await work(dir);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
};

/** Producers that count what they observe, each answering its request back with a page-load value of `load`. */
function producers(load: unknown, seen: string[]): Producers {
	const out: Record<string, (request: unknown) => Promise<unknown>> = {};
	for (const stage of ['load', 'states', 'journeys', 'menus', 'wall']) out[stage] = async (request) => (seen.push(stage), stage === 'load' ? load : { stage, request, shot: Buffer.from(stage) });
	return out as unknown as Producers;
}

test("a stage's row is kept as it returns while the route's check runs, and a later part takes it back without observing it again", async () => {
	await withDir(async (dir) => {
		let open = true;
		const first = new Continuation({ dir }, '/docs', { flags: 1 }, () => open);
		const seen: string[] = [];
		const adopted: unknown[] = [];
		const p = continuing(producers({ olds: [] }, seen), first, async (v) => void adopted.push(v)) as unknown as Record<string, (r: unknown) => Promise<unknown>>;
		await p.load!({ light: false });
		await p.states!({ viewports: [] });
		// The deadline closes the route's pages: what a stage returns after that is not kept.
		open = false;
		await p.journeys!({});
		const ended = await first.end('limit');
		assert.deepEqual(ended.parts.map((x) => [x.rows, x.units, x.ended]), [[2, 0, 'limit']]);
		assert.ok(hasContinuation(dir, '/docs'));

		const second = new Continuation({ dir }, '/docs', { flags: 1 }, () => true);
		const again: string[] = [];
		const q = continuing(producers({ olds: [] }, again), second, async (v) => void adopted.push(v)) as unknown as Record<string, (r: unknown) => Promise<unknown>>;
		await q.load!({ light: false });
		assert.deepEqual(await q.states!({ viewports: [] }), { stage: 'states', request: { viewports: [] }, shot: Buffer.from('states') }, 'the kept row, its bytes as they were');
		await q.journeys!({});
		// A request the judge works out otherwise (another earlier row) is another row: observed.
		await q.states!({ viewports: ['desktop'] });
		// The bot-wall stage is observed every part.
		await q.wall!({});
		assert.deepEqual(again, ['journeys', 'states', 'wall']);
		assert.deepEqual(adopted, [{ olds: [] }], 'a kept page load is adopted as a load the part made');
		assert.deepEqual(second.earlier.map((x) => x.seconds >= 0), [true]);
		const done = await second.end('verdict');
		assert.equal(done.parts.length, 2);
		assert.ok(!hasContinuation(dir, '/docs'), 'a route with its verdict keeps no work');
	});
});

test('work kept for another check of the route (other flags) is dropped, and a unit is done once across parts', async () => {
	await withDir(async (dir) => {
		const a = new Continuation({ dir }, '/x', { flags: 1 }, () => true);
		let runs = 0;
		const work = async () => (runs++, { replayed: [1, 2] });
		assert.deepEqual(await a.unit('journeys: replays', 'second old replay', { name: 'j1' }, work), { replayed: [1, 2] });
		await a.end('limit');
		const b = new Continuation({ dir }, '/x', { flags: 1 }, () => true);
		assert.deepEqual(await b.unit('journeys: replays', 'second old replay', { name: 'j1' }, work), { replayed: [1, 2] });
		assert.equal(runs, 1, 'taken back, not replayed');
		await b.unit('journeys: replays', 'second old replay', { name: 'j2' }, work);
		assert.equal(runs, 2, 'another journey is its own unit');
		assert.deepEqual((await b.end('limit')).split, ['journeys: replays']);
		const other = new Continuation({ dir }, '/x', { flags: 2 }, () => true);
		await other.unit('journeys: replays', 'second old replay', { name: 'j1' }, work);
		assert.equal(runs, 3, 'kept under other flags: done again');
		assert.deepEqual(other.earlier, []);
	});
});

const continuingRoute = (route: string, parts = 1): Route & { infrastructure: { cause: string; message: string } } => ({ route, ok: false, infrastructure: { cause: CONTINUES, message: `continues in a later part: part ${parts} stopped at its 3600 s limit, steps done 4 of 9 (load both sides; running: touch); it kept 6 stage rows and 0 units of work` }, continued: { parts: Array.from({ length: parts }, () => ({ seconds: 3600 })) } });

test('a later part with a verdict stands for the part that stopped; parts that all continue leave the furthest; other routes are untouched', () => {
	const done: Route = { route: '/a', ok: false, failures: [{ dimension: 'css', check: 'x' }], continued: { parts: [{ seconds: 3600 }, { seconds: 900 }] } };
	const routes = [continuingRoute('/a'), { route: '/b', ok: true }, done, continuingRoute('/c'), continuingRoute('/c', 2), { route: '/d', ok: true }, { route: '/d', ok: false }];
	assert.deepEqual(latestParts(routes), [{ route: '/b', ok: true }, done, continuingRoute('/c', 2), { route: '/d', ok: true }, { route: '/d', ok: false }]);
});

test('the routes the shards stopped at their limit with work kept are each planned into a later shard of their own', async () => {
	await withDir(async (dir) => {
		const verdicts = (n: number, routes: unknown[]) => mkdir(join(dir, `check-verdicts-${n}`), { recursive: true }).then(() => writeFile(join(dir, `check-verdicts-${n}`, 'verdicts.json'), JSON.stringify({ routes, stopped: [] })));
		await verdicts(3, [continuingRoute('/create'), { route: '/ok', ok: true }]);
		await verdicts(1, [continuingRoute('/docs/b'), { route: '/stuck', ok: false, infrastructure: { cause: 'check timeout', message: 'incomplete: timed out after 3600 s' } }]);
		assert.deepEqual(await continuedRoutes(dir), [{ shard: CONTINUED_SHARD + 1, route: '/docs/b', from: 1 }, { shard: CONTINUED_SHARD + 2, route: '/create', from: 3 }]);
		// The first round's shard for /create ran out of room with the route still continuing: the second round takes it, and only it.
		await verdicts(CONTINUED_SHARD + 2, [continuingRoute('/create', 5)]);
		await verdicts(CONTINUED_SHARD + 1, [{ route: '/docs/b', ok: true }]);
		assert.deepEqual(await continuedRoutes(dir), [{ shard: CONTINUED_SHARD + 1, route: '/docs/b', from: 1 }, { shard: CONTINUED_SHARD + 2, route: '/create', from: 3 }], 'round 1 reads the check\'s own shards only');
		assert.deepEqual(await continuedRoutes(dir, 2), [{ shard: CONTINUED_SHARD + CONTINUE_ROUND + 1, route: '/create', from: CONTINUED_SHARD + 2 }]);
		assert.deepEqual([...shardJobs([{ name: 'continue (2001, 1)', status: 'completed', conclusion: 'success' }, { name: 'continue-2 (2101, 2002)', status: 'in_progress' }])], [[2001, { state: 'ended', conclusion: 'success' }], [2101, { state: 'running' }]]);
	});
});

test("the reuse store's join keeps both parts' server answers for a continued route's rows", async () => {
	await withDir(async (dir) => {
		const at = (shard: string) => join(dir, 'shards', shard, '.migrate', 'reuse', 'docs-abc', 'rows');
		await mkdir(at('check-1'), { recursive: true });
		await mkdir(at('check-2001'), { recursive: true });
		await writeFile(join(at('check-1'), 'answers-k.json'), JSON.stringify({ '/api/a': '200 x' }));
		await writeFile(join(at('check-2001'), 'answers-k.json'), JSON.stringify({ '/api/b': '200 y' }));
		await writeFile(join(at('check-1'), 'row1.json'), '{}');
		await joinKept(join(dir, 'shards'), join(dir, 'out'));
		assert.deepEqual(JSON.parse(await readFile(join(dir, 'out', 'docs-abc', 'rows', 'answers-k.json'), 'utf8')), { '/api/a': '200 x', '/api/b': '200 y' });
		assert.ok(existsSync(join(dir, 'out', 'docs-abc', 'rows', 'row1.json')));
	});
});

const shards = new Map([[1, { routes: ['/docs/a', '/docs/b'] }], [2, { routes: ['/blog/x'] }]]);

test('the report so far lists a continued route as continuing while a later part runs, then with that part\'s verdict, never as passed meanwhile', () => {
	const finals = new Map([[1, { routes: [continuingRoute('/docs/a'), { route: '/docs/b', ok: true, failures: [] }], stopped: [] }]]);
	const base = { shards, finals, streamed: new Map<number, Route[]>([[2, [{ route: '/blog/x', ok: true, failures: [] }]]]) };
	// The shards ended; the continue job is not planned yet.
	const planning = soFar({ ...base, jobs: new Map([[1, { state: 'ended' as const }], [2, { state: 'running' as const }]]), ended: false });
	assert.deepEqual(planning.continuing.map((c) => c.route), ['/docs/a']);
	assert.match(planning.continuing[0]!.why, /^waiting for a later shard to continue it; so far: continues in a later part: part 1 stopped/);
	assert.deepEqual(planning.notFinished, []);
	assert.equal(counts(planning.routes).green, 2);
	const text = render('run', planning);
	assert.match(text, /^2 of 3 routes done \(2 green\); 1 continuing; 0 not finished; 0 still to come\.$/m);
	assert.match(text, /^Continuing \(1\): stopped at the time limit with their finished stages kept; a later part checks what is left\. Not passed until it ends\.$/m);
	// Planned into shard 2001, which runs.
	const continued = new Map([[CONTINUED_SHARD + 1, { route: '/docs/a', from: 1 }]]);
	const running = soFar({ ...base, continued, jobs: new Map([[1, { state: 'ended' as const }], [CONTINUED_SHARD + 1, { state: 'running' as const }]]), ended: false });
	assert.match(running.continuing[0]!.why, /^continuing in shard 2001; /);
	// Its part streamed a verdict: the route is done, red here, and the stopped part is gone.
	const verdict: Route = { route: '/docs/a', ok: false, failures: [{ dimension: 'css', check: 'computed style of link "Home"' }], continued: { parts: [{ seconds: 3600 }, { seconds: 1200 }] } };
	const done = soFar({ ...base, continued, streamed: new Map([...base.streamed, [CONTINUED_SHARD + 1, [continuingRoute('/docs/a', 2), verdict]]]), jobs: new Map([[CONTINUED_SHARD + 1, { state: 'running' as const }]]), ended: false });
	assert.deepEqual(done.continuing, []);
	assert.deepEqual(done.routes.filter((r) => r.route === '/docs/a'), [verdict]);
	// A run that ended with the route still continuing (its later part ran out of time) lists it as not finished.
	const ended = soFar({ ...base, continued, finals: new Map([...finals, [CONTINUED_SHARD + 1, { routes: [continuingRoute('/docs/a', 5)], stopped: [] }]]), jobs: new Map(), ended: true });
	assert.deepEqual(ended.continuing, []);
	assert.deepEqual(ended.notFinished.map((n) => n.route), ['/docs/a']);
	assert.match(ended.notFinished[0]!.why, /part 5 stopped/);
});
