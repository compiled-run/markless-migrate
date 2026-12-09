import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { shareLayoutLater } from '../src/check/report-judge.ts';
import { causeGroups, compareGroups, counts, readUploaded, render, shardJobs, soFar, type Route, type Uploaded } from '../scripts/check-report.ts';
import { dealWaves, firstWave, joinGroups, layoutOwnersOf, planGroups, unreported, waveOrder } from '../scripts/check-shards.ts';
import { backendIds, pass, verdictOf, zipOne } from '../scripts/route-stream.ts';
import { narrow } from '../scripts/check-routes.ts';

const css = (check: string) => ({ dimension: 'css', check });
const red = (route: string, ...checks: string[]): Route => ({ route, ok: false, failures: checks.map(css) });
const green = (route: string): Route => ({ route, ok: true, failures: [] });

const groups = [
	{ representative: '/docs/a', members: ['/docs/a', '/docs/b', '/docs/c', '/docs/d'] },
	{ representative: '/blog/x', members: ['/blog/x', '/blog/y'] },
];

test('a run takes one route of each template group first, biggest group first, then the rest by group size', () => {
	const { order, leads } = waveOrder(['/blog/y', '/docs/c', '/about', '/docs/a', '/blog/x', '/docs/b'], groups);
	assert.deepEqual(leads, ['/docs/a', '/blog/x', '/about']);
	assert.deepEqual(order, ['/docs/a', '/blog/x', '/about', '/docs/b', '/docs/c', '/blog/y']);
	// A run of some routes leads a group with the first of its members it checks when the representative is not among them.
	assert.deepEqual(waveOrder(['/docs/d', '/docs/c'], groups).leads, ['/docs/c']);
});

test("the first wave packs leads into at most the shards that run at once, each within its budget, and leaves a lead too long for it to the later shards", () => {
	const ms = new Map([['/a', 1000], ['/b', 1500], ['/c', 900], ['/d', 5000], ['/e', 200]]);
	assert.deepEqual(firstWave(['/a', '/b', '/c', '/d', '/e'], (r) => ms.get(r), 2000, 2), [['/a', '/c'], ['/b', '/e']]);
	assert.deepEqual(firstWave(['/a', '/b', '/c'], (r) => ms.get(r), 2000, 1), [['/a', '/c']], 'no third shard past the cap');
	assert.deepEqual(firstWave(['/x', '/y', '/z'], () => undefined, 2000, 2), [['/x'], ['/y']], 'with no estimate a lead has a shard of its own');
});

test('dealt in waves, every route is in exactly one shard, the first wave first, and endpoints and redirects go with the first later shard', () => {
	const routes = ['/docs/a', '/docs/b', '/docs/c', '/docs/d', '/blog/x', '/blog/y', '/about'];
	const costs = new Map(routes.map((r) => [r, 600_000]));
	const { shards, waves } = dealWaves({ routes, endpoints: ['/robots.txt'], redirects: ['/old/'] }, groups, { wanted: 2, costs, budgetMs: 1_000_000, firstShards: 3 });
	assert.deepEqual(waves.first, [1, 2, 3]);
	assert.deepEqual(shards.slice(0, 3).map((s) => s.routes), [['/docs/a'], ['/blog/x'], ['/about']]);
	assert.deepEqual(shards.flatMap((s) => s.routes).sort(), [...routes].sort());
	assert.deepEqual(shards.flatMap((s) => s.endpoints ?? []), ['/robots.txt']);
	assert.deepEqual(shards[3]!.redirects, ['/old/']);
	assert.equal(shards[3]!.routes[0], '/docs/b', 'the later shards take bigger groups first');
	const only = dealWaves({ routes, endpoints: ['/robots.txt'] }, groups, { wanted: 2, costs, budgetMs: 1_000_000, firstShards: 3, onlyFirst: true });
	assert.deepEqual(only.shards.flatMap((s) => s.routes), ['/docs/a', '/blog/x', '/about']);
	assert.deepEqual(only.shards.flatMap((s) => s.endpoints ?? []), []);
});

test("a first wave holds the routes that exercise its leads' shared layout controls, the most needed first, and only routes the run checks", () => {
	const routes = ['/docs/a', '/docs/b', '/docs/c', '/docs/d', '/blog/x', '/blog/y', '/about'];
	const costs = new Map(routes.map((r) => [r, 600_000]));
	// The header's owner is /docs/c, a member of the docs group and no lead; /blog/x's footer is owned by /blog/y.
	const owners = new Map([['/docs/a', ['/docs/c']], ['/blog/x', ['/docs/c', '/blog/y']], ['/about', ['/docs/c', '/elsewhere']]]);
	const options = { wanted: 2, costs, budgetMs: 1_000_000, firstShards: 6, onlyFirst: true };
	const without = dealWaves({ routes }, groups, options);
	assert.deepEqual(without.shards.flatMap((s) => s.routes), ['/docs/a', '/blog/x', '/about'], 'without the survey the owners are not in the wave');
	const wave = dealWaves({ routes }, groups, { ...options, owners });
	assert.deepEqual(wave.shards.flatMap((s) => s.routes), ['/docs/c', '/blog/y', '/docs/a', '/blog/x', '/about'], 'the owner three leads need first, then the one one lead needs; a route the run does not check is not added');
	assert.deepEqual(wave.waves.order.slice(0, 5), ['/docs/c', '/blog/y', '/docs/a', '/blog/x', '/about']);
	assert.deepEqual([...wave.waves.order].sort(), [...routes].sort(), 'every route still once in the order');
	const all = dealWaves({ routes }, groups, { ...options, onlyFirst: false, owners });
	assert.deepEqual(all.shards.flatMap((s) => s.routes).sort(), [...routes].sort(), 'a whole run still checks every route once');
});

test("each route's layout owners are read from the survey under every role, never the route itself", () => {
	const survey = { version: 1 as const, roles: [
		{ role: null, routes: [{ route: '/a', layout: ['header'], own: 0 }, { route: '/b', layout: ['header', 'footer'], own: 0 }] },
		{ role: 'admin', routes: [{ route: '/a', layout: [], own: 0 }, { route: '/b', layout: ['panel'], own: 50 }, { route: '/c', layout: ['panel'], own: 0 }] },
	] };
	// /b is past its room (40 controls of its own), so /c, the next route with the panel, owns it.
	assert.deepEqual(Object.fromEntries(layoutOwnersOf(survey)), { '/b': ['/a', '/c'] });
});

test("the survey slices' template groups join into the site's, and slices that grouped a template differently are an error", () => {
	assert.equal(joinGroups([[groups[0]!], [groups[0]!, groups[1]!]]).length, 2);
	assert.throws(() => joinGroups([[groups[0]!], [{ representative: '/docs/a', members: ['/docs/a'] }]]), /differently/);
});

test('a run of some routes keeps each in its own list, and a route the targets do not hold is refused', () => {
	assert.deepEqual(narrow({ routes: ['/a', '/b'], redirects: ['/c/'] }, ['/b', '/c/']), { routes: ['/b'], endpoints: [], redirects: ['/c/'], unchecked: [] });
	assert.throws(() => narrow({ routes: ['/a'] }, ['/z']), /not routes of the targets: \/z/);
});

const shards = new Map([
	[1, { routes: ['/docs/a', '/blog/x'] }],
	[2, { routes: ['/docs/b', '/docs/c'] }],
	[3, { routes: ['/docs/d', '/blog/y'] }],
]);

test('mid-run, the report so far has the ended shards, each finished route of a running shard, and what is still running or waiting', () => {
	const up: Uploaded = {
		shards,
		waves: { first: [1], order: [], budgetSeconds: 2400, groups: 2 },
		finals: new Map([[1, { routes: [red('/docs/a', 'computed style of link "Home"'), green('/blog/x')], stopped: [] }]]),
		streamed: new Map([[2, [red('/docs/b', 'computed style of link "Docs"')]]]),
		jobs: new Map([[1, { state: 'ended', conclusion: 'success' }], [2, { state: 'running' }]]),
		ended: false,
	};
	const s = soFar(up);
	assert.deepEqual(counts(s.routes), { red: 2, green: 1 });
	assert.equal(s.early, 1);
	assert.deepEqual(s.running, [{ shard: 2, left: ['/docs/c'] }]);
	assert.deepEqual(s.waiting, [{ shard: 3, left: ['/docs/d', '/blog/y'] }]);
	assert.deepEqual(s.first, { done: 2, routes: 2, shards: [1] });
	assert.deepEqual(causeGroups(s.routes), [{ cause: 'css: computed style of link "…"', routes: ['/docs/a', '/docs/b'], rows: 2 }]);
	const text = render('run 1', s);
	assert.match(text, /^3 of 6 routes done \(1 green, 2 red\); 0 not finished; 3 still to come\.$/m);
	assert.match(text, /First wave .*: 2 of 2 routes done\./);
	assert.match(text, /^ {2}2 routes, 2 rows: css: computed style of link "…" {2}\(\/docs\/a, \/docs\/b\)$/m);
	assert.match(text, /^ {2}shard 2: 1 routes left \(\/docs\/c\)$/m);
});

test("a run's endpoints and redirects are counted apart from its pages, so a shard holding all of them reads as its pages plus a few requests", () => {
	// As dealWaves deals them: every endpoint and redirect with the first later shard (here 2 pages, 1 endpoint and 40 redirects).
	const redirects = Array.from({ length: 40 }, (_, i) => `/old-${i}/`);
	const dealt = new Map([
		[1, { routes: ['/docs/a', '/blog/x'] }],
		[2, { routes: ['/docs/b', '/docs/c'], endpoints: ['/robots.txt'], redirects }],
	]);
	const s = soFar({ shards: dealt, waves: { first: [1], order: [], budgetSeconds: 2400, groups: 2 }, finals: new Map(), streamed: new Map([[1, [green('/docs/a')]], [2, [green('/docs/b'), green('/robots.txt'), green('/old-0/')]]]), jobs: new Map([[1, { state: 'running' }], [2, { state: 'running' }]]), ended: false });
	assert.equal(s.total, 4, 'the pages only');
	assert.deepEqual({ total: s.others.total, done: s.others.done }, { total: 41, done: 2 });
	assert.deepEqual(s.running, [{ shard: 1, left: ['/blog/x'] }, { shard: 2, left: ['/docs/c'], others: 39 }]);
	const text = render('run', s);
	assert.match(text, /^2 of 4 routes done \(2 green\); 0 not finished; 2 still to come\.$/m);
	assert.match(text, /^Endpoints and redirects \(a few HTTP requests each, no browser\): 2 of 41 done\.$/m);
	assert.match(text, /^ {2}shard 2: 1 routes left \(\/docs\/c\), then 39 endpoints and redirects$/m);
	// At the end, every endpoint and redirect with a result: none left, and the pages' count is still the pages'.
	const end = soFar({ shards: dealt, finals: new Map([[1, { routes: ['/docs/a', '/blog/x'].map(green), stopped: [] }], [2, { routes: ['/docs/b', '/docs/c', '/robots.txt', ...redirects].map(green), stopped: [] }]]), streamed: new Map(), jobs: new Map(), ended: true });
	assert.match(render('run', end), /^4 of 4 routes done \(4 green\); 0 not finished; 0 still to come\.$/m);
	assert.equal(end.others.done, 41);
});

test('a route stopped at its time limit is listed as not finished with the stages it finished, and never counted green', () => {
	const timedOut: Route = { route: '/docs/c', ok: false, infrastructure: { cause: 'check timeout', message: 'incomplete: timed out after 3600 s, steps done 8 of 9 (load both sides, journeys; running: responsiveness): a request failed just before it stopped' } };
	const outOfTime: Route = { route: '/docs/d', ok: false, failures: [{ dimension: 'http', check: 'the check of this route', actual: 'incomplete: timed out after 3600 s, steps done 2 of 6 (load both sides, forced states; running: journeys); both apps were still answering' }] };
	const s = soFar({ shards, finals: new Map(), streamed: new Map([[2, [timedOut]], [3, [outOfTime]]]), jobs: new Map([[2, { state: 'running' }], [3, { state: 'running' }]]), ended: false });
	assert.deepEqual(s.notFinished.map((n) => [n.route, /steps done \d of \d \(/.test(n.why)]), [['/docs/c', true], ['/docs/d', true]]);
	assert.equal(counts(s.routes).green, undefined);
	assert.match(render('run', s), /Not finished \(2\): never counted as passed\./);
});

test('a cancelled run still reports: its routes with no verdict are not finished, with the stages their check got through', () => {
	const s = soFar({
		shards,
		finals: new Map([[3, { routes: [green('/docs/d')], stopped: [{ route: '/blog/y', stages: ['load both sides', 'forced states'] }] }]]),
		streamed: new Map([[2, [green('/docs/b')]]]),
		jobs: new Map([[1, { state: 'ended', conclusion: 'cancelled' }], [2, { state: 'ended', conclusion: 'cancelled' }], [3, { state: 'ended', conclusion: 'cancelled' }]]),
		ended: true,
	});
	assert.deepEqual(s.running, []);
	assert.deepEqual(s.waiting, []);
	assert.deepEqual(s.notFinished.map((n) => n.route).sort(), ['/blog/x', '/blog/y', '/docs/a', '/docs/c']);
	assert.match(s.notFinished.find((n) => n.route === '/blog/y')!.why, /stages done: load both sides, forced states$/);
	assert.deepEqual(counts(s.routes), { green: 2, 'not checked': 4 });
});

const owner = (route: string): Route & Record<string, unknown> => ({ route, ok: false, failures: [{ dimension: 'behaviour', check: 'open menu "Docs"' }], dimensions: {}, coverage: { exercised: 1, elements: [{ element: 'button "Docs"', signature: 'nav button Docs', by: 'open menu "Docs"', journeys: ['open menu "Docs"'] }] } }) as never;
const sharer = (route: string, of: string): Route & Record<string, unknown> => ({ route, ok: true, failures: [], dimensions: {}, sharedLater: true, coverage: { exercised: 0, elements: [{ element: 'button "Docs"', signature: 'nav button Docs', shared: of }] } }) as never;

test("a route sharing its layout waits for the owner's verdict, then takes the owner's rows as the merge does", () => {
	const waitingFor = soFar({ shards, finals: new Map(), streamed: new Map([[2, [sharer('/docs/b', '/docs/a')]]]), jobs: new Map([[2, { state: 'running' }], [1, { state: 'running' }]]), ended: false });
	assert.equal(waitingFor.awaitingOwner, 1);
	assert.deepEqual(causeGroups(waitingFor.routes), [], 'no red row for an owner still running');
	const both = soFar({ shards, finals: new Map(), streamed: new Map([[1, [owner('/docs/a')]], [2, [sharer('/docs/b', '/docs/a')]]]), jobs: new Map([[2, { state: 'running' }], [1, { state: 'running' }]]), ended: false });
	assert.equal(both.awaitingOwner, 0);
	assert.deepEqual(causeGroups(both.routes).map((g) => [g.cause, g.routes]), [['behaviour: open menu "…"', ['/docs/a']], ['behaviour: open menu "…", in the layout shared with /docs/a', ['/docs/b']]]);
	// A streamed verdict is written before the check marks it as sharing (that comes after the shard's last route): its shared controls say so.
	const { sharedLater: _, ...unmarked } = sharer('/docs/b', '/docs/a');
	const streamed = soFar({ shards, finals: new Map(), streamed: new Map([[1, [owner('/docs/a')]], [2, [unmarked as Route]]]), jobs: new Map([[2, { state: 'running' }], [1, { state: 'running' }]]), ended: false });
	assert.deepEqual(compareGroups(streamed.routes, both.routes), []);
});

test('seeded defect: a red row put into one streamed route shows in the report so far, and at the end the report groups exactly as the merge of the same shards', () => {
	const finals = new Map([
		[1, { routes: [owner('/docs/a'), green('/blog/x')], stopped: [] }],
		[2, { routes: [sharer('/docs/b', '/docs/a'), red('/docs/c', 'computed style of link "Home"', 'computed style of link "Docs"')], stopped: [] }],
		[3, { routes: [green('/docs/d')], stopped: [{ route: '/blog/y', stages: ['load both sides'] }] }],
	]);
	// While shard 3 runs, the defect seeded into /docs/d's streamed verdict is in the report so far.
	const seeded = soFar({ shards, finals: new Map([[1, finals.get(1)!]]), streamed: new Map([[3, [red('/docs/d', 'font-size of heading "Intro"')]]]), jobs: new Map([[3, { state: 'running' }]]), ended: false });
	assert.ok(causeGroups(seeded.routes).some((g) => g.cause === 'css: font-size of heading "…"' && g.routes.includes('/docs/d')));
	// The end: what merge joins (shard reports, a stopped shard's routes as not checked, shared layout from the owners) groups as the report so far.
	const end = soFar({ shards, finals, streamed: new Map(), jobs: new Map(), ended: true });
	const merged = shareLayoutLater([...[...finals.values()].flatMap((f) => f.routes), ...unreported(new Map([[3, { routes: ['/blog/y'] }]]), new Map([[3, new Set<string>()]]))] as never) as unknown as Route[];
	assert.deepEqual(compareGroups(end.routes, merged), []);
	assert.deepEqual(compareGroups(seeded.routes, merged).length > 0, true, 'and the comparison does see a difference');
});

test("each shard's state comes from its jobs: a check or slice-finish job ends it, a sliced route's earlier jobs only say it runs", () => {
	const by = shardJobs([
		{ name: 'check (1)', status: 'completed', conclusion: 'success' },
		{ name: 'check / check (2)', status: 'in_progress', conclusion: null },
		{ name: 'check (3)', status: 'queued', conclusion: null },
		{ name: 'slice-explore (1001)', status: 'completed', conclusion: 'success' },
		{ name: 'slice-replay (1001, 1, 2)', status: 'in_progress', conclusion: null },
		{ name: 'slice-explore (1002)', status: 'completed', conclusion: 'success' },
		{ name: 'merge', status: 'queued', conclusion: null },
	]);
	assert.deepEqual(Object.fromEntries(by), { 1: { state: 'ended', conclusion: 'success' }, 2: { state: 'running' }, 3: { state: 'waiting' }, 1001: { state: 'running' }, 1002: { state: 'waiting' } });
});

test('the stream uploads each finished route once as a zip artifact, prefers the judged result, retries a failed upload and sends a rewritten one again', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'route-stream-'));
	try {
		await mkdir(join(dir, 'check-progress', 'run'), { recursive: true });
		await writeFile(join(dir, 'check-progress', 'run', '1.json'), JSON.stringify({ route: '/a', result: { route: '/a', ok: false }, judged: { route: '/a', ok: true } }));
		await writeFile(join(dir, 'check-progress', 'run', '2.json.tmp'), '{');
		const got: { name: string; data: string }[] = [];
		let fail = true;
		const service = { upload: async (name: string, _file: string, data: Buffer) => (fail && name.endsWith('-2') ? Promise.reject(new Error('503')) : void got.push({ name, data: data.toString() })) };
		const sent = new Map<string, number>();
		const next = { n: 1 };
		assert.deepEqual(await pass(dir, 'check-route-4', service, sent, next, () => {}), { uploaded: 1, failed: 0 });
		assert.deepEqual(JSON.parse(got[0]!.data), { route: '/a', result: { route: '/a', ok: true } });
		await writeFile(join(dir, 'check-progress', 'run', '2.json'), JSON.stringify({ route: '/b', role: 'admin', result: { route: '/b', ok: true } }));
		assert.deepEqual(await pass(dir, 'check-route-4', service, sent, next, () => {}), { uploaded: 0, failed: 1 });
		fail = false;
		assert.deepEqual(await pass(dir, 'check-route-4', service, sent, next, () => {}), { uploaded: 1, failed: 0 });
		assert.deepEqual(got.map((g) => g.name), ['check-route-4-1', 'check-route-4-2']);
		await utimes(join(dir, 'check-progress', 'run', '1.json'), new Date(), new Date(Date.now() + 5000));
		assert.deepEqual((await pass(dir, 'check-route-4', service, sent, next, () => {})).uploaded, 1, 'a rewritten result goes again under the next number');
		assert.equal(verdictOf('{"route":"/x"}'), undefined);
		// The zip holds the one file, readable by unzip as an artifact download is.
		const zip = join(dir, 'v.zip');
		await writeFile(zip, zipOne('verdict.json', Buffer.from('{"route":"/a"}')));
		assert.equal(execFileSync('unzip', ['-p', zip, 'verdict.json'], { encoding: 'utf8' }), '{"route":"/a"}');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("the artifact service's run and job ids come from the runtime token's Actions.Results scope", () => {
	const token = ['h', Buffer.from(JSON.stringify({ scp: 'Actions.ExampleScope Actions.Results:run-123:job-456' })).toString('base64url'), 's'].join('.');
	assert.deepEqual(backendIds(token), { workflow_run_backend_id: 'run-123', workflow_job_run_backend_id: 'job-456' });
	assert.throws(() => backendIds(['h', Buffer.from('{}').toString('base64url'), 's'].join('.')), /no Actions.Results scope/);
});

test('the report reads a run\'s artifacts as gh run download leaves them: shard files, final verdicts and streamed ones', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'check-report-'));
	try {
		const put = async (path: string, value: unknown) => {
			await mkdir(join(dir, path, '..'), { recursive: true });
			await writeFile(join(dir, path), JSON.stringify(value));
		};
		await put('x-check-shards/shard-1.json', { routes: ['/a'] });
		await put('x-check-shards/shard-2.json', { routes: ['/b', '/c'] });
		await put('x-check-shards/waves.json', { first: [1], order: ['/a', '/b', '/c'], budgetSeconds: 2400, groups: 1 });
		await put('x-check-verdicts-1/verdicts.json', { routes: [green('/a')], stopped: [] });
		await put('x-check-route-2-2/verdict.json', { route: '/b', result: red('/b', 'x') });
		await put('x-check-route-2-1/verdict.json', { route: '/b', result: green('/b') });
		await put('other-check-route-2-1/verdict.json', { route: '/z', result: green('/z') });
		const up = await readUploaded(dir, 'x-', new Map([[2, { state: 'running' }]]), false);
		assert.deepEqual([...up.shards.keys()].sort(), [1, 2]);
		assert.deepEqual(up.streamed.get(2)?.map((r) => r.ok), [true, false], 'in upload order, so the newest verdict of a route stands');
		const s = soFar(up);
		assert.deepEqual(counts(s.routes), { green: 1, red: 1 });
		assert.deepEqual(s.running, [{ shard: 2, left: ['/c'] }]);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("a shard's verdicts are what the merge reads of it, and a route with no result lists the stages its check finished", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'verdicts-'));
	try {
		await mkdir(join(dir, '.migrate', 'check-progress', 'run'), { recursive: true });
		await writeFile(join(dir, '.migrate', 'check-progress', 'run', '1.json'), JSON.stringify({ route: '/a', result: { route: '/a', ok: false }, judged: { route: '/a', ok: true } }));
		await writeFile(join(dir, 'shard.json'), JSON.stringify({ routes: ['/a', '/b'], endpoints: [], redirects: [] }));
		await writeFile(join(dir, 'check.txt'), '[profile] /b load both sides: 12.5 s\nother\n[profile] /b forced states: 3.0 s\n');
		execFileSync(process.execPath, ['scripts/check-shards.ts', 'verdicts', join(dir, '.migrate'), join(dir, 'shard.json'), join(dir, 'out.json'), join(dir, 'check.txt')]);
		assert.deepEqual(JSON.parse(await readFile(join(dir, 'out.json'), 'utf8')), { routes: [{ route: '/a', ok: true }], stopped: [{ route: '/b', stages: ['load both sides', 'forced states'] }] });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("the site's template groups come from the plan a survey's check recorded, and observations with no plan are an error, not an empty list", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'plan-groups-'));
	try {
		await writeFile(join(dir, 'run.ndjson'), `${JSON.stringify({ kind: 'header', v: 1, header: {} })}\n${JSON.stringify({ kind: 'event', event: { kind: 'plan', endpoints: [], redirects: [], groups } })}\n`);
		assert.deepEqual(await planGroups(join(dir, 'run.ndjson')), groups);
		await writeFile(join(dir, 'none.ndjson'), `${JSON.stringify({ kind: 'header', v: 1, header: {} })}\n`);
		await assert.rejects(planGroups(join(dir, 'none.ndjson')), /records no plan event/);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("a lead nobody timed counts as the median of the run's own timed routes, and only once a quarter of them are timed, as split counts it", () => {
	const routes = ['/docs/a', '/blog/x', '/about', '/docs/b', '/docs/c', '/docs/d', '/blog/y', '/z'];
	// Times of other pages (another run's) say nothing of these: with one of eight timed, each untimed lead gets a shard of its own.
	const elsewhere = new Map([['/about', 600_000], ...Array.from({ length: 40 }, (_, i) => [`/other/${i}`, 3_000_000] as const)]);
	assert.deepEqual(dealWaves({ routes }, groups, { wanted: 1, costs: elsewhere, budgetMs: 2_400_000, firstShards: 5 }).waves.first, [1, 2, 3, 4]);
	// With a quarter timed, the median of those stands in: here past the budget, so only the timed lead fits.
	const timed = new Map([['/about', 600_000], ['/docs/b', 3_000_000], ['/docs/c', 3_000_000]]);
	const { shards, waves } = dealWaves({ routes }, groups, { wanted: 1, costs: timed, budgetMs: 2_400_000, firstShards: 5 });
	assert.deepEqual(waves.first.map((n) => shards[n - 1]!.routes), [['/about']]);
});

// Each engine's own passes (`check --engine-pass`), jobs of their own beside Chromium's shards.
const inFirefox = (route: string, check: string, accepted?: unknown): Route => ({ route, ok: false, failures: [{ dimension: 'behaviour', check: `in Firefox: ${check}`, engine: 'Firefox', ...(accepted ? { accepted } : {}) }], engines: [{ engine: 'Firefox', stage: 'journeys', viewport: 'desktop' }] }) as never;
const passed = (route: string, engine: 'Firefox' | 'WebKit'): Route => ({ route, ok: true, failures: [], engines: [{ engine, stage: 'journeys', viewport: 'desktop' }] }) as never;

test("each engine's own passes are reported apart (done, red, not finished), a finished pass's rows go into its route, and Chromium's verdicts never wait for them", () => {
	const s = soFar({
		shards,
		finals: new Map([[1, { routes: [green('/docs/a'), green('/blog/x')], stopped: [] }], [2, { routes: [green('/docs/b'), green('/docs/c')], stopped: [] }]]),
		streamed: new Map(),
		jobs: new Map([[1, { state: 'ended', conclusion: 'success' }], [2, { state: 'ended', conclusion: 'success' }], [3, { state: 'running' }]]),
		ended: false,
		engines: new Map([
			['firefox', { shards: new Map([[1, { routes: ['/docs/a', '/blog/x', '/docs/b'] }], [2, { routes: ['/docs/c', '/docs/d'] }]]), finals: new Map([[1, { routes: [inFirefox('/docs/a', 'click button "Show"'), passed('/blog/x', 'Firefox')], stopped: [{ route: '/docs/b', stages: ['load both sides'] }] }]]), streamed: new Map([[2, [passed('/docs/c', 'Firefox')]]]), jobs: new Map([[1, { state: 'ended', conclusion: 'success' }], [2, { state: 'running' }]]) }],
			['webkit', { shards: new Map([[1, { routes: ['/docs/a', '/blog/x', '/docs/b', '/docs/c', '/docs/d'] }]]), finals: new Map(), streamed: new Map(), jobs: new Map() }],
		]),
	});
	// Chromium's four routes are done whatever the engines' state; the Firefox row turns /docs/a red, as the merge folds it.
	assert.deepEqual(counts(s.routes), { red: 1, green: 3 });
	assert.deepEqual(s.notFinished, [], "an engine's pass not finished is not Chromium's route not finished");
	const [firefox, webkit] = s.engines;
	assert.deepEqual({ done: firefox!.done, red: firefox!.red, notFinished: firefox!.notFinished.map((n) => n.route), running: firefox!.running }, { done: 3, red: 1, notFinished: ['/docs/b'], running: [{ shard: 2, left: ['/docs/d'] }] });
	assert.deepEqual({ done: webkit!.done, waiting: webkit!.waiting.map((w) => w.left.length) }, { done: 0, waiting: [5] });
	const text = render('run', s);
	assert.match(text, /^Firefox, its own jobs .*: 3 of 5 routes done, 1 red in Firefox, 1 not finished; 1 routes in 1 shards running, 0 in 0 shards waiting for a runner\.$/m);
	assert.match(text, /^ {2}\/docs\/b: not finished in Firefox: Firefox shard 1 stopped before this route had a result \(success\); stages done: load both sides$/m);
	assert.match(text, /^WebKit, its own jobs .*: 0 of 5 routes done, 0 red in WebKit, 0 not finished; 0 routes in 0 shards running, 5 in 1 shards waiting for a runner\.$/m);
	assert.ok(causeGroups(s.routes).some((g) => g.cause.startsWith('behaviour: in Firefox: click button') && g.routes.includes('/docs/a')));
});

test("an engine's pass jobs are told apart from Chromium's shard of the same number by the engine their matrix names", () => {
	const jobs = [
		{ name: 'check (3)', status: 'in_progress', conclusion: null },
		{ name: 'check (3, firefox)', status: 'completed', conclusion: 'success' },
		{ name: 'check / check (1, webkit)', status: 'queued', conclusion: null },
		{ name: 'slice-replay (1001, 1, 2)', status: 'in_progress', conclusion: null },
	];
	assert.deepEqual(Object.fromEntries(shardJobs(jobs)), { 3: { state: 'running' }, 1001: { state: 'running' } });
	assert.deepEqual(Object.fromEntries(shardJobs(jobs, 'firefox')), { 3: { state: 'ended', conclusion: 'success' } });
	assert.deepEqual(Object.fromEntries(shardJobs(jobs, 'webkit')), { 1: { state: 'waiting' } });
});

test("seeded defect: a row only Firefox's own pass finds reaches the merged report and the report so far alike, a row Chromium reports word for word is reported once, and a pass that did not finish fails the gate", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'engine-merge-'));
	try {
		const put = async (path: string, value: unknown) => {
			await mkdir(join(dir, path, '..'), { recursive: true });
			await writeFile(join(dir, path), JSON.stringify(value));
		};
		const both = { dimension: 'behaviour', check: 'click button "Menu"', viewport: 'desktop', expected: 'opens menu', actual: 'nothing' };
		await put('shards/check-shards/shard-1.json', { routes: ['/a', '/b'] });
		await put('shards/check-shards/firefox/shard-1.json', { routes: ['/a'] });
		await put('shards/check-shards/firefox/shard-2.json', { routes: ['/b'] });
		await put('shards/check-1/report.json', { routes: [{ route: '/a', ok: false, dimensions: { behaviour: 'fail' }, failures: [both] }, { route: '/b', ok: true, dimensions: { behaviour: 'pass' }, failures: [] }] });
		const seeded = { dimension: 'behaviour', check: 'in Firefox: click button "Show"', viewport: 'desktop', expected: 'shows note', actual: 'nothing', engine: 'Firefox' };
		await put('engines/firefox/check-firefox-1/report.json', { routes: [{ route: '/a', ok: false, failures: [{ ...both, check: `in Firefox: ${both.check}`, engine: 'Firefox' }, seeded], engines: [{ engine: 'Firefox', stage: 'journeys', viewport: 'desktop' }] }] });
		// Firefox shard 2 wrote no report: /b's Firefox pass did not finish.
		const out = execFileSync(process.execPath, ['scripts/check-shards.ts', 'merge', join(dir, 'shards'), join(dir, 'merged'), join(dir, 'shards/check-shards'), '--engines', join(dir, 'engines')]).toString();
		assert.match(out, /Firefox: 1 routes passed over, 1 without a result/);
		const merged = (JSON.parse(await readFile(join(dir, 'merged/report.json'), 'utf8')) as { routes: (Route & { enginePasses?: { engine: string; finished: boolean; why?: string }[]; engines?: unknown[] })[] }).routes;
		const a = merged.find((r) => r.route === '/a')!;
		assert.deepEqual(a.failures!.map((f) => f.check), ['click button "Menu"', 'in Firefox: click button "Show"']);
		assert.deepEqual(a.enginePasses, [{ engine: 'Firefox', finished: true }]);
		const b = merged.find((r) => r.route === '/b')!;
		assert.equal(b.ok, true, "Chromium's verdict of /b stands");
		assert.equal(b.enginePasses?.[0]?.finished, false);
		assert.match(b.enginePasses![0]!.why!, /Firefox shard 2 wrote no report/);
		assert.throws(() => execFileSync(process.execPath, ['scripts/check-shards.ts', 'gate', join(dir, 'merged')], { stdio: 'pipe' }), "the gate counts /b's Firefox pass as not finished");
		// The report so far, from the verdicts the same shards uploaded, groups as the merge does.
		const so = soFar({ shards: new Map([[1, { routes: ['/a', '/b'] }]]), finals: new Map([[1, { routes: JSON.parse(await readFile(join(dir, 'shards/check-1/report.json'), 'utf8')).routes, stopped: [] }]]), streamed: new Map(), jobs: new Map(), ended: true, engines: new Map([['firefox', { shards: new Map([[1, { routes: ['/a'] }], [2, { routes: ['/b'] }]]), finals: new Map([[1, { routes: JSON.parse(await readFile(join(dir, 'engines/firefox/check-firefox-1/report.json'), 'utf8')).routes, stopped: [] }]]), streamed: new Map(), jobs: new Map() }]]) });
		assert.deepEqual(compareGroups(so.routes, merged), []);
		assert.deepEqual(so.engines[0]!.notFinished.map((n) => n.route), ['/b']);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("the report reads each engine's artifacts beside Chromium's: its shard files under check-shards/<engine>, its final and streamed verdicts", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'check-report-engines-'));
	try {
		const put = async (path: string, value: unknown) => {
			await mkdir(join(dir, path, '..'), { recursive: true });
			await writeFile(join(dir, path), JSON.stringify(value));
		};
		await put('check-shards/shard-1.json', { routes: ['/a', '/b'] });
		await put('check-shards/firefox/shard-1.json', { routes: ['/a'] });
		await put('check-shards/firefox/shard-2.json', { routes: ['/b'] });
		await put('check-verdicts-1/verdicts.json', { routes: [green('/a'), green('/b')], stopped: [] });
		await put('check-firefox-verdicts-1/verdicts.json', { routes: [passed('/a', 'Firefox')], stopped: [] });
		await put('check-firefox-route-2-1/verdict.json', { route: '/b', result: inFirefox('/b', 'press Escape') });
		const up = await readUploaded(dir, '', new Map([[1, { state: 'ended' }]]), false, new Map([['firefox', new Map([[2, { state: 'running' as const }]])]]));
		assert.deepEqual([...up.shards.keys()], [1], "an engine's shard files are not Chromium's");
		assert.deepEqual([...up.engines!.get('firefox')!.shards.keys()].sort(), [1, 2]);
		const s = soFar(up);
		assert.deepEqual(counts(s.routes), { green: 1, red: 1 });
		assert.deepEqual({ done: s.engines[0]!.done, red: s.engines[0]!.red }, { done: 2, red: 1 });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
