import assert from 'node:assert/strict';
import { test } from 'node:test';
import { constants } from 'node:buffer';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { accounts, checkAccountLines, checkReuseAccount, combine, profiled, costsOf, datasets, joinKept, joinOld, lostUploads, phases, readReport, reports, routeTimes, split, summary, unfinished, unreported, estimatesOf, MAX_SLICES, SLICED_SHARD, sliceLong, writeReport } from '../scripts/check-shards.ts';
import { writeTally } from '../src/check/stage-tally.ts';

test('targets are dealt across shards in turn, with nothing lost or repeated', () => {
	const routes = Array.from({ length: 10 }, (_, i) => `/r${i}`);
	const shards = split({ routes, endpoints: ['/robots.txt'], redirects: ['/a/', '/b/'] }, 3);
	assert.deepEqual(shards.map((s) => s.routes.length), [4, 3, 3]);
	assert.deepEqual(shards.flatMap((s) => s.routes).sort(), [...routes].sort());
	assert.deepEqual(shards.flatMap((s) => s.redirects), ['/a/', '/b/']);
	assert.deepEqual(shards.flatMap((s) => s.endpoints), ['/robots.txt']);
});

test('the merged summary counts each state and lists the leading causes of the red routes', () => {
	const text = summary([
		{ route: '/b', ok: false, failures: [{ dimension: 'css', check: 'computed style of link "Home"' }, { dimension: 'css', check: 'computed style of link "Docs"' }] },
		{ route: '/a', ok: true, failures: [] },
		{ route: '/c', ok: false, infrastructure: { message: 'timeout' } },
		{ route: '/d', ok: false, failures: [{ dimension: 'visual', check: 'screenshot', accepted: { reason: 'x' } }] },
	]);
	assert.match(text, /^1 green, 2 red, 1 not checked, of 4/);
	assert.match(text, /\| 1 \| css: computed style of link "…" \|/);
	assert.match(text, /\| `\/a` \| green \|/);
	assert.ok(text.indexOf('`/a`') < text.indexOf('`/b`'));
});

test('a shard that wrote no report has each of its targets listed as not checked, so the merge never counts it green or drops it', () => {
	const shards = new Map(split({ routes: ['/a', '/b', '/c'], endpoints: ['/robots.txt'], redirects: ['/a/'] }, 2).map((s, i) => [i + 1, s] as const));
	const missing = unreported(shards, new Map([[2, new Set(['/b'])]]));
	assert.deepEqual(missing.map((r) => r.route), ['/a', '/c', '/robots.txt', '/a/']);
	assert.ok(missing.every((r) => !r.ok && /^shard 1 wrote no report/.test(r.infrastructure?.message ?? '')));
	assert.match(summary(missing), /^4 not checked, of 4/);
	assert.deepEqual(unreported(shards, new Map([[1, new Set(['/a', '/c', '/robots.txt', '/a/'])], [2, new Set(['/b'])]])), []);
});

test('a route a shard\'s report leaves out is not checked, as when the shard wrote none', () => {
	const shards = new Map(split({ routes: ['/a', '/b'] }, 1).map((s, i) => [i + 1, s] as const));
	const missing = unreported(shards, new Map([[1, new Set(['/a'])]]));
	assert.deepEqual(missing.map((r) => [r.route, r.ok, /has no result/.test(r.infrastructure?.message ?? '')]), [['/b', false, true]]);
});

test('runs that each checked part of a route combine into one result: green only when every part is, and a route a part names but did not measure is not checked', () => {
	const routes = combine([
		{ name: 'routes', targets: { routes: ['/a', '/b', '/c'], redirects: ['/a/'] }, routes: [{ route: '/a', ok: true, failures: [] }, { route: '/b', ok: true, failures: [] }, { route: '/c', ok: false, failures: [{ dimension: 'css', check: 'x' }] }, { route: '/a/', ok: true }] },
		{ name: 'page load', targets: { routes: ['/a', '/b'] }, routes: [{ route: '/a', ok: false, failures: [{ dimension: 'load', check: 'First Contentful Paint' }] }] },
	]);
	const by = new Map(routes.map((r) => [r.route, r]));
	assert.equal(routes.length, 4);
	assert.deepEqual(by.get('/a')?.failures?.map((f) => f.dimension), ['load']);
	assert.equal(by.get('/a')?.ok, false);
	assert.equal(by.get('/b')?.ok, false);
	assert.match(by.get('/b')?.infrastructure?.message ?? '', /^page load has no result/);
	assert.equal(by.get('/a/')?.ok, true);
	assert.match(summary(routes), /^1 green, 2 red, 1 not checked, of 4/);
});

test('the merged summary says how many results were reused, and marks each reused route', () => {
	const text = summary([
		{ route: '/a', ok: true, failures: [], reused: { checkedAt: '2026-10-28T00:00:00.000Z' } },
		{ route: '/b', ok: true, failures: [] },
	]);
	assert.match(text, /^2 green, of 2; 1 reused, their HTML and code unchanged since their last check/);
	assert.match(text, /\| `\/a` \| green, reused from 2026-10-28 \|/);
	assert.match(text, /\| `\/b` \| green \|/);
});

test("the shards' reuse folders are joined route folder by route folder, each file as the shard that wrote it last left it, with its time", async () => {
	const from = await mkdtemp(join(tmpdir(), 'kept-'));
	const put = async (shard: string, rel: string, value: string, at: string) => {
		const path = join(from, shard, 'app', '.migrate', 'reuse', rel);
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, value);
		await utimes(path, new Date(at), new Date(at));
	};
	await put('check-1', 'docs-a-1111111111/result-k1.json', 'a', '2026-10-27T00:00:00.000Z');
	await put('check-1', 'docs-a-1111111111/rows/r1.json', 'older', '2026-10-20T00:00:00.000Z');
	await put('check-2', 'docs-a-1111111111/rows/r1.json', 'newer', '2026-10-28T00:00:00.000Z');
	await put('check-2', 'docs-b-2222222222/rows/blobs/abc', 'blob', '2026-10-28T00:00:00.000Z');
	await put('check-1', '.pulled.json', JSON.stringify({ 'docs-a-1111111111': { 'result-k1.json': 1 } }), '2026-10-28T00:00:00.000Z');
	await put('check-2', '.pulled.json', JSON.stringify({ 'docs-b-2222222222': { 'rows/blobs/abc': 4 } }), '2026-10-28T00:00:00.000Z');
	await writeFile(join(from, 'check-1', 'app', '.migrate', 'report.json'), '{}');
	const to = join(from, 'out');
	assert.equal(await joinKept(from, to), 2);
	assert.equal(await readFile(join(to, 'docs-a-1111111111/rows/r1.json'), 'utf8'), 'newer');
	assert.equal((await stat(join(to, 'docs-a-1111111111/rows/r1.json'))).mtime.toISOString(), '2026-10-28T00:00:00.000Z');
	assert.deepEqual(JSON.parse(await readFile(join(to, '.pulled.json'), 'utf8')), { 'docs-a-1111111111': { 'result-k1.json': 1 }, 'docs-b-2222222222': { 'rows/blobs/abc': 4 } });
});

test('a route not checked, or stopped part way at --timeout, is counted at the top of the summary and makes the run red', () => {
	const routes = [
		{ route: '/a', ok: true },
		{ route: '/b', ok: false, failures: [{ dimension: 'http', check: 'the check of this route' }] },
		{ route: '/c', ok: false, infrastructure: { cause: 'check timeout', message: 'incomplete: timed out after 3600 s, steps done 3 of 6' } },
		{ route: '/d', ok: false, failures: [{ dimension: 'visual', check: 'screenshot' }] },
		{ route: '/e', ok: false, blocked: { status: 403 }, infrastructure: { cause: 'blocked' } },
	];
	assert.deepEqual(unfinished(routes).map((r) => r.route), ['/b', '/c']);
	assert.match(summary(routes), /\n\*\*2 of 5 routes were not checked to the end \(not checked, or incomplete at --timeout\), so this run is red\.\*\*/);
	assert.doesNotMatch(summary([{ route: '/a', ok: true }]), /not checked to the end/);
});

test("shards are packed longest first by each route's time in an earlier run, so no runner is left with the slow pages", () => {
	const targets = { routes: ['/a', '/b', '/c', '/d', '/e', '/f'], endpoints: [], redirects: [], unchecked: [] };
	const earlier = costsOf([
		{ route: '/a', ok: true, timing: { ms: 4_000_000 } },
		{ route: '/b', ok: true, timing: { ms: 3_800_000 } },
		{ route: '/c', ok: true, timing: { ms: 100_000 } },
		{ route: '/d', ok: true, timing: { ms: 120_000 } },
		{ route: '/e', ok: true },
	] as never);
	const shards = split(targets, 3, earlier);
	// /e and /f were not timed: each counts as the median time, 3,800 s.
	assert.deepEqual(shards.map((s) => s.routes), [['/a'], ['/b', '/f'], ['/e', '/d', '/c']]);
	// Dealt in turn, as before, the two slow pages would share a runner with others.
	assert.deepEqual(split(targets, 3).map((s) => s.routes), [['/a', '/d'], ['/b', '/e'], ['/c', '/f']]);
	assert.deepEqual(split(targets, 3, costsOf([{ route: '/a', ok: true, timing: { ms: 1 } }] as never)).map((s) => s.routes), [['/a', '/d'], ['/b', '/e'], ['/c', '/f']], 'times for under a quarter of the routes are not used');
});

test('when the routes\' estimated time would leave a shard past its step, there are as many more shards as it takes, each within it', () => {
	const routes = Array.from({ length: 600 }, (_, i) => `/r${i}`);
	const earlier = costsOf(routes.slice(0, 225).map((route, i) => ({ route, ok: true, timing: { ms: 1_000_000 + (i % 5) * 200_000 } })) as never);
	const fitMs = 19_200_000 * 0.6;
	const shards = split({ routes, endpoints: ['/robots.txt'], redirects: [], unchecked: [] }, 24, earlier, fitMs);
	assert.ok(shards.length > 24 && shards.length <= 256, String(shards.length));
	const cost = (r: string) => earlier.get(r) ?? 1_400_000;
	const loads = shards.map((s) => s.routes.reduce((t, r) => t + cost(r), 0));
	assert.ok(Math.max(...loads) <= fitMs + 1_800_000, String(Math.max(...loads)));
	assert.deepEqual(shards.flatMap((s) => s.routes).sort(), [...routes].sort());
	assert.equal(split({ routes, endpoints: [], redirects: [], unchecked: [] }, 24, undefined, fitMs).length, 24, 'with no times to go by, the shards asked for');
	assert.equal(split({ routes: routes.slice(0, 20), endpoints: [], redirects: [], unchecked: [] }, 24, earlier, fitMs).length, 24, 'routes that fit keep the shards asked for');
	assert.equal(split({ routes: Array.from({ length: 40_000 }, (_, i) => `/r${i}`), endpoints: [], redirects: [], unchecked: [] }, 24, costsOf(Array.from({ length: 40_000 }, (_, i) => ({ route: `/r${i}`, ok: true, timing: { ms: 1_000_000 } })) as never), fitMs).length, 256, 'never past what a job matrix holds');
});

test("a route's newest time in any earlier run packs the shards, and a route stopped at its deadline took at least the deadline", () => {
	const newest = [
		{ route: '/a', ok: true, timing: { ms: 10 } },
		{ route: '/b', ok: false, infrastructure: { cause: 'check timeout', message: 'incomplete: timed out after 1800 s, steps done 3 of 8: ...' } },
		{ route: '/c', ok: false, failures: [{ dimension: 'http', check: 'the check of this route', actual: 'incomplete: timed out after 900 s, steps done 9 of 10' }] },
		{ route: '/d', ok: false, infrastructure: { cause: 'shard not finished', message: 'shard 2 wrote no report' } },
	];
	const older = [
		{ route: '/a', ok: true, timing: { ms: 99 } },
		{ route: '/d', ok: true, timing: { ms: 7 } },
	];
	assert.deepEqual([...costsOf(newest as never, older as never)], [['/a', 10], ['/b', 1_800_000], ['/c', 900_000], ['/d', 7]]);
});

test("a shard's route times come from its progress files when it stopped before its report", async () => {
	const root = await mkdtemp(join(tmpdir(), 'times-'));
	const dir = join(root, '.migrate/check-progress/abc');
	await mkdir(dir, { recursive: true });
	await writeFile(join(dir, '1.json'), JSON.stringify({ route: '/a', result: { route: '/a', ok: true, failures: [], timing: { ms: 1234, steps: [{ name: 'explore', ms: 1000 }] } } }));
	await writeFile(join(dir, '2.json'), JSON.stringify({ route: '/b', result: { route: '/b', ok: false, failures: [], infrastructure: { cause: 'check timeout', message: 'incomplete: timed out after 60 s, steps done 2 of 6 (load both sides, forced states; running: journeys)' } } }));
	await writeFile(join(dir, '3.json'), JSON.stringify({ route: '/c', result: { route: '/c', ok: false, failures: [], infrastructure: { message: 'no answer' } } }));
	const times = await routeTimes(join(root, '.migrate'));
	assert.deepEqual(times.sort((x, y) => (x.route < y.route ? -1 : 1)), [{ route: '/a', timing: { ms: 1234 } }, { route: '/b', infrastructure: { cause: 'check timeout', message: 'incomplete: timed out after 60 s, steps done 2 of 6 (load both sides, forced states; running: journeys)' } }]);
	assert.deepEqual([...costsOf(times as never)], [['/a', 1234], ['/b', 60_000]]);
	assert.equal(estimatesOf(times as never).get('/b'), (60_000 * 6) / 2, 'how far the stopped route got stays with its time, so the next run scales it');
});

test("a stopped shard's routes are merged as its report would have marked them, when its progress files say", async () => {
	const root = await mkdtemp(join(tmpdir(), 'judged-'));
	const dir = join(root, 'check-2/app/.migrate/check-progress/abc');
	await mkdir(dir, { recursive: true });
	const row = { dimension: 'rendered', check: 'accessibility tree' };
	await writeFile(join(dir, '1.json'), JSON.stringify({ route: '/a', result: { route: '/a', ok: false, dimensions: { rendered: 'fail' }, failures: [row] }, judged: { route: '/a', ok: true, dimensions: { rendered: 'pass' }, failures: [{ ...row, accepted: { reason: 'r', by: 'markless-migrate', date: 'd', automatic: 'framework-markup' } }] } }));
	await writeFile(join(dir, '2.json'), JSON.stringify({ route: '/b', result: { route: '/b', ok: true, dimensions: { rendered: 'pass' }, failures: [] } }));
	const got = (await reports(root)).flatMap((r) => r.routes).sort((x, y) => (x.route < y.route ? -1 : 1));
	assert.deepEqual(got.map((r) => [r.route, r.ok, (r as { dimensions?: Record<string, string> }).dimensions?.rendered]), [['/a', true, 'pass'], ['/b', true, 'pass']]);
});

test('the merged summary tells the runner time of each part of the check, the original served and the old-side store counts', async () => {
	const routes = [
		{ route: '/a', ok: true, timing: { ms: 3_600_000, steps: [{ name: 'explore old', ms: 1_800_000 }, { name: 'motion', ms: 900_000 }] } },
		{ route: '/b', ok: true, timing: { ms: 3_600_000, steps: [{ name: 'explore old', ms: 1_800_000 }] } },
		{ route: '/c', ok: false, infrastructure: { cause: 'shard not finished' } },
	];
	const { phases: parts, routeMs, timed } = phases(routes as never);
	assert.deepEqual(parts, [{ name: 'explore old', ms: 3_600_000, routes: 2 }, { name: 'motion', ms: 900_000, routes: 1 }]);
	assert.equal(routeMs, 7_200_000);
	assert.equal(timed, 2);
	const root = await mkdtemp(join(tmpdir(), 'datasets-'));
	for (const [n, cache] of [[1, { hit: 1, miss: 3, changed: 0, 'stale-checker': 0 }], [2, { hit: 0, miss: 2, changed: 1, 'stale-checker': 1 }]] as const) {
		await mkdir(join(root, `check-${n}/app/.migrate`), { recursive: true });
		await writeFile(join(root, `check-${n}/app/.migrate/report.json`), JSON.stringify({ routes: [], cache }));
	}
	await mkdir(join(root, 'check-3/app/.migrate/check-progress/x'), { recursive: true });
	await mkdir(join(root, 'check-times-1'), { recursive: true });
	const data = await datasets(root, 'f'.repeat(64));
	assert.deepEqual(data, { original: 'f'.repeat(64), shards: { reported: 2, progressOnly: 1 }, store: { hit: 1, miss: 5, changed: 1, 'stale-checker': 1, shards: 2 } });
	const text = summary(routes as never, data);
	assert.match(text, /\| Original \(originalId\) \| `ffffffffffff` \|/);
	assert.match(text, /\| Old-side store entries reused \(hit\) \| 1 of 8, over 2 shards \|/);
	assert.match(text, /\| Routes timed \(finished, or stopped at their deadline\) \| 2 of 3 \|/);
	assert.match(text, /2\.0 runner-hours over 2 routes/);
	assert.match(text, /\| explore old \| 1\.0 \| 50% \| 2 \|/);
	assert.deepEqual(accounts([{ route: '/a', ok: true }] as never), [], 'nothing to tell without times or data');
});

test("a route stopped at its deadline still counts each part it finished, from its shard's profile lines, with counts left out of the part's name", async () => {
	const root = await mkdtemp(join(tmpdir(), 'profile-'));
	await mkdir(join(root, 'check-1/_temp'), { recursive: true });
	await writeFile(join(root, 'check-1/_temp/check.txt'), ['[profile] /a explore old: 1800.0 s', '[profile] /a replay 303 journeys old and new: 900.5 s', 'other output', '[profile] /b replay 12 journeys old and new: 99.5 s', ''].join('\n'));
	const profile = await profiled(root);
	const routes = [
		{ route: '/a', ok: false, infrastructure: { cause: 'check timeout', message: 'incomplete: timed out after 3600 s, steps done 2 of 3' } },
		{ route: '/b', ok: true, timing: { ms: 100_000, steps: [{ name: 'ignored when profiled', ms: 1 }] } },
	];
	const { phases: parts, routeMs, timed } = phases(routes as never, profile);
	assert.deepEqual(parts, [{ name: 'explore old', ms: 1_800_000, routes: 1 }, { name: 'replay N journeys old and new', ms: 1_000_000, routes: 2 }]);
	assert.equal(routeMs, 3_700_000);
	assert.equal(timed, 2);
});

test("every shard's old-side cache entries and the earlier joined ones become one cache", async () => {
	const root = await mkdtemp(join(tmpdir(), 'join-old-'));
	for (const [dir, name] of [['shards/check-1/app/.migrate/cache/old', 'capture-a.bin'], ['shards/check-2/app/.migrate/cache/old', 'capture-b.bin'], ['shards/check-2/app/.migrate/slow-network', 'n1.json'], ['earlier/old-joined/cache/old', 'capture-c.bin'], ['shards/check-1/app/.migrate/reuse', 'r.json']] as const) {
		await mkdir(join(root, dir), { recursive: true });
		await writeFile(join(root, dir, name), name);
	}
	assert.equal(await joinOld(join(root, 'earlier'), join(root, 'out')), 1);
	assert.equal(await joinOld(join(root, 'shards'), join(root, 'out')), 3);
	assert.deepEqual((await readdir(join(root, 'out/cache/old'))).sort(), ['capture-a.bin', 'capture-b.bin', 'capture-c.bin']);
	assert.deepEqual(await readdir(join(root, 'out/slow-network')), ['n1.json']);
});

test("a shard whose log says it kept results or recorded old pages, but whose artifact holds none, is named as an upload that lost them", async () => {
	const root = await mkdtemp(join(tmpdir(), 'uploaded-'));
	const shard = async (n: number, log: string, files: string[]) => {
		await mkdir(join(root, `check-${n}`, '_temp'), { recursive: true });
		await writeFile(join(root, `check-${n}`, '_temp', 'check.txt'), log);
		for (const f of files) {
			await mkdir(join(root, `check-${n}`, 'app', '.migrate', f), { recursive: true });
			await writeFile(join(root, `check-${n}`, 'app', '.migrate', f, 'entry.json'), '{}');
		}
	};
	await shard(1, '--reuse: kept 3 results for later runs.\nOld side from the cache (.migrate/cache): 0 reused because nothing the old page loads changed, 2 not cached yet.', ['reuse', 'cache/old']);
	await shard(2, '--reuse: kept 2 results for later runs.\nOld side from the cache (.migrate/cache): 0 reused because nothing the old page loads changed, 1 not cached yet.', []);
	await shard(3, '--reuse: kept 0 results for later runs.', []);
	await shard(4, 'Old side from the cache (.migrate/cache): 3 reused because nothing the old page loads changed, 1 not cached yet; 0 written for later runs.', []);
	await shard(5, 'Old side from the cache (.migrate/cache): 0 reused because nothing the old page loads changed, 2 not cached yet; 1 written for later runs.', []);
	assert.deepEqual(await lostUploads(root), ['check-2 kept 2 results for later runs, but its artifact has none', 'check-2 wrote 1 old-side cache entries, but its artifact has none', 'check-5 wrote 1 old-side cache entries, but its artifact has none'], 'a miss it could not cache writes nothing, and nothing is lost');
});

test("a shard stopped before writing its report still gives each route it finished, from the results it wrote route by route", async () => {
	const root = await mkdtemp(join(tmpdir(), 'partial-'));
	const progress = join(root, 'check-3', 'app', '.migrate', 'check-progress', 'abc');
	await mkdir(progress, { recursive: true });
	await writeFile(join(progress, '1.json'), JSON.stringify({ route: '/a', result: { route: '/a', ok: true, failures: [] } }));
	await writeFile(join(progress, '2.json'), JSON.stringify({ route: '/b', result: { route: '/b', ok: false, failures: [{ dimension: 'css', check: 'x' }] } }));
	const done = join(root, 'check-4', 'app', '.migrate');
	await mkdir(join(done, 'check-progress', 'abc'), { recursive: true });
	await writeFile(join(done, 'report.json'), JSON.stringify({ routes: [{ route: '/c', ok: true, failures: [] }] }));
	await writeFile(join(done, 'check-progress', 'abc', '1.json'), JSON.stringify({ route: '/c', result: { route: '/c', ok: true, failures: [] } }));
	const got = (await reports(root)).flatMap((r) => r.routes.map((x) => `${/check-(\d+)/.exec(r.path)![1]} ${x.route}`)).sort();
	assert.deepEqual(got, ['3 /a', '3 /b', '4 /c'], 'a shard with a report is read from it alone');
});

test('a route whose only failures say what was not verified is incomplete, never red, and a route with one real difference is red', () => {
	const text = summary([
		{ route: '/calendar', ok: false, failures: [{ dimension: 'behaviour', check: 'not exercised: button "October 31"' }, { dimension: 'behaviour', check: 'not exercised: button "October 30"' }] },
		{ route: '/stopped', ok: false, failures: [{ dimension: 'http', check: 'the check of this route' }] },
		{ route: '/menu', ok: false, failures: [{ dimension: 'behaviour', check: 'not exercised: button "More"' }, { dimension: 'behaviour', check: 'click button "Open"' }] },
	]);
	assert.match(text, /^1 red, 2 incomplete, of 3/);
	assert.match(text, /\| `\/calendar` \| incomplete \|/);
	assert.match(text, /\| `\/menu` \| red \|/);
});

test('a route the earlier run says takes longer than its timeout, or that stopped at its deadline, is taken out of the shards and checked in slices, one per timeout of its estimate', () => {
	const earlier = [
		{ route: '/a', ok: true, timing: { ms: 600_000 } },
		{ route: '/b', ok: false, timing: { ms: 4_000_000 }, infrastructure: { cause: 'incomplete', message: 'exploring stopped at its time cap (3600 s) after 210 of its 450 journeys: the machine ran far slower' } },
		{ route: '/c', ok: false, infrastructure: { cause: 'check timeout', message: 'incomplete: timed out after 7200 s, steps done 3 of 9' } },
		{ route: '/d', ok: true, timing: { ms: 100_000_000 } },
	];
	const estimates = estimatesOf(earlier);
	assert.equal(Math.round(estimates.get('/b')!), Math.round((4_000_000 * 450) / 210));
	assert.equal(estimates.get('/c'), (7_200_000 * 9) / 3, 'stopped at its deadline after 3 of 9 steps: it takes about three deadlines');
	const { kept, sliced } = sliceLong({ routes: ['/a', '/b', '/c', '/d', '/e'], endpoints: ['/x'] }, estimates, 7_200_000);
	assert.deepEqual(kept.routes, ['/a', '/e']);
	const near = sliceLong({ routes: ['/near', '/far'] }, new Map([['/near', 7_005_000], ['/far', 5_000_000]]), 7_200_000);
	assert.deepEqual([near.kept.routes, near.sliced.map((r) => [r.route, r.slices])], [['/far'], [['/near', 2]]], 'a route that finished just under its timeout is sliced: on a slower runner it would stop');
	assert.deepEqual(kept.endpoints, ['/x']);
	assert.deepEqual(sliced, [{ shard: SLICED_SHARD + 1, route: '/b', slices: 2 }, { shard: SLICED_SHARD + 2, route: '/c', slices: 3 }, { shard: SLICED_SHARD + 3, route: '/d', slices: MAX_SLICES }]);
	const held = sliceLong({ routes: ['/a', '/b', '/c', '/d', '/e'] }, estimates, 7_200_000, new Set(['/c']));
	assert.deepEqual([held.kept.routes, held.sliced.map((r) => r.route)], [['/a', '/c', '/e'], ['/b', '/d']], "a long route the original's dataset holds is checked whole, reading the dataset, not sliced to observe the original live");
});

test('a written report reads back as it was, and a report.json written whole still reads', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'report-'));
	const report = { routes: [{ route: '/a', ok: true, failures: [] }, { route: '/b', ok: false, failures: [{ dimension: 'css', check: 'line\nbreak ]' }] }], datasets: { original: 'x' }, phases: [{ name: 'explore', ms: 1 }] };
	await writeReport(join(dir, 'report.json'), report);
	assert.deepEqual(await readReport(join(dir, 'report.json')), report);
	await writeReport(join(dir, 'empty.json'), { routes: [] });
	assert.deepEqual(await readReport(join(dir, 'empty.json')), { routes: [] });
	await writeFile(join(dir, 'whole.json'), JSON.stringify(report, null, '\t'));
	assert.deepEqual(await readReport(join(dir, 'whole.json')), report);
	assert.deepEqual((await reports(dir)).find((r) => r.path.endsWith('report.json'))?.routes, report.routes);
	await rm(dir, { recursive: true });
});

test('a merged report larger than the longest string JavaScript can hold is written and read back', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'report-'));
	const text = 'x'.repeat(2 ** 25);
	const n = Math.ceil(constants.MAX_STRING_LENGTH / text.length) + 1;
	const routes = Array.from({ length: n }, (_, i) => ({ route: `/r${i}`, ok: false, failures: [{ dimension: 'rendered', check: 'visible text', actual: text }] }));
	assert.throws(() => JSON.stringify({ routes }), RangeError);
	await writeReport(join(dir, 'report.json'), { routes });
	assert.ok((await stat(join(dir, 'report.json'))).size > constants.MAX_STRING_LENGTH);
	const back = await readReport(join(dir, 'report.json'));
	assert.deepEqual(back.routes?.map((r) => r.route), routes.map((r) => r.route));
	assert.equal((back.routes?.[n - 1]?.failures?.[0] as { actual?: string } | undefined)?.actual?.length, text.length);
	await rm(dir, { recursive: true });
});

test('a route\'s steps done count only its top-level stages, not the parts timed inside them, so a stopped route\'s estimate scales by what it had left', async () => {
	const { profiled, stepsDone } = await import('../src/check/run.ts');
	const route = `/steps-${Math.random()}`;
	await Promise.all([
		profiled(route, 'forced states', async () => {}),
		profiled(route, 'journeys', async () => {
			await profiled(route, 'explore old', async () => {});
			await profiled(route, 'retime main', async () => {});
		}),
	]);
	assert.match(stepsDone(route), /^steps done 2 of /);
});

test('a shard the slicing leaves with no routes is not dealt: every route sliced leaves no plain shard at all', async () => {
	const { execFileSync } = await import('node:child_process');
	const dir = await mkdtemp(join(tmpdir(), 'split-'));
	await writeFile(join(dir, 'targets.json'), JSON.stringify({ routes: ['/dashboard', '/date-picker', '/short'], endpoints: ['/api/x'], redirects: [] }));
	await writeFile(join(dir, 'earlier.json'), JSON.stringify({ routes: [{ route: '/dashboard', ok: true, timing: { ms: 7_005_000 } }, { route: '/date-picker', ok: true, timing: { ms: 7_000_000 } }, { route: '/short', ok: true, timing: { ms: 60_000 } }] }));
	const matrix = (shards: number) => JSON.parse(execFileSync(process.execPath, ['scripts/check-shards.ts', 'split', join(dir, 'targets.json'), String(shards), join(dir, `out-${shards}`), join(dir, 'earlier.json'), '--slice-over', '7200'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString()) as number[];
	assert.deepEqual(matrix(3), [1], 'three shards for the one route left: one plain shard');
	const one = JSON.parse(await readFile(join(dir, 'out-3', 'shard-1.json'), 'utf8')) as { routes: string[]; endpoints: string[] };
	assert.deepEqual([one.routes, one.endpoints], [['/short'], ['/api/x']]);
	await writeFile(join(dir, 'targets.json'), JSON.stringify({ routes: ['/dashboard', '/date-picker'], endpoints: [], redirects: [] }));
	assert.deepEqual(matrix(2), [], 'both routes sliced: no plain shard');
});

test("the pages a run deals are written beside its shards, so each engine's own passes check those and no more: a first-wave-only run's are its leads alone", async () => {
	const { execFileSync } = await import('node:child_process');
	const dir = await mkdtemp(join(tmpdir(), 'split-pages-'));
	const routes = ['/docs/a', '/docs/b', '/docs/c', '/blog/x', '/blog/y', '/about', '/long'];
	await writeFile(join(dir, 'targets.json'), JSON.stringify({ routes, endpoints: ['/api/x'], redirects: ['/old/'] }));
	await writeFile(join(dir, 'groups.json'), JSON.stringify({ groups: [{ representative: '/docs/a', members: ['/docs/a', '/docs/b', '/docs/c'] }, { representative: '/blog/x', members: ['/blog/x', '/blog/y'] }] }));
	await writeFile(join(dir, 'earlier.json'), JSON.stringify({ routes: [...routes.filter((r) => r !== '/long').map((route) => ({ route, ok: true, timing: { ms: 60_000 } })), { route: '/long', ok: true, timing: { ms: 9_000_000 } }] }));
	const pages = async (out: string, ...extra: string[]) => {
		execFileSync(process.execPath, ['scripts/check-shards.ts', 'split', join(dir, 'targets.json'), '2', join(dir, out), join(dir, 'earlier.json'), '--slice-over', '7200', '--groups', join(dir, 'groups.json'), '--first-wave', '2400', '--first-shards', '3', ...extra], { stdio: 'ignore' });
		return (JSON.parse(await readFile(join(dir, out, 'pages.json'), 'utf8')) as { routes: string[]; endpoints: string[]; redirects: string[] });
	};
	const whole = await pages('whole');
	assert.deepEqual([...whole.routes].sort(), [...routes].sort(), 'every route, the sliced one too');
	assert.deepEqual([whole.endpoints, whole.redirects], [[], []], 'endpoints and redirects have no behaviour pass');
	const first = await pages('first', '--only-first');
	assert.deepEqual([...first.routes].sort(), ['/about', '/blog/x', '/docs/a'], 'the first wave alone: no later route, and no sliced route');
	await rm(dir, { recursive: true, force: true });
});

test("an engine's own pass folds into its route as the inline engines did: its rows named, one Chromium reports word for word left out, the engine's rows of an earlier result replaced, and a pass that did not finish adds nothing and says why", async () => {
	const { foldEngine } = await import('../src/check/engines.ts');
	const dims = { behaviour: 'pass' } as never;
	const row = (check: string, engine?: 'Firefox' | 'WebKit') => ({ route: '/a', dimension: 'behaviour' as const, check: engine ? `in ${engine}: ${check}` : check, viewport: 'desktop', expected: 'x', actual: 'y', hint: '', ...(engine ? { engine } : {}) });
	const chromium = { route: '/a', ok: false, dimensions: dims, failures: [row('click "Menu"'), row('old row', 'Firefox')], engines: [{ engine: 'Firefox' as const, stage: 'journeys' as const, viewport: 'desktop' }] } as never;
	const pass = { route: '/a', ok: false, dimensions: dims, failures: [row('click "Menu"', 'Firefox'), row('click "Show"', 'Firefox')], engines: [{ engine: 'Firefox' as const, stage: 'journeys' as const, viewport: 'desktop' }, { engine: 'Firefox' as const, stage: 'menus' as const, viewport: 'mobile', notRun: 'no phone' }] } as never;
	const folded = foldEngine(chromium, 'firefox', pass);
	assert.deepEqual(folded.failures.map((f) => f.check), ['click "Menu"', 'in Firefox: click "Show"']);
	assert.deepEqual(folded.engines?.map((r) => `${r.stage} ${r.viewport}${r.notRun ? ' not run' : ''}`), ['journeys desktop', 'menus mobile not run']);
	assert.deepEqual(folded.enginePasses, [{ engine: 'Firefox', finished: true }]);
	assert.equal(folded.dimensions.behaviour, 'fail');
	// The same pass folded again (a kept result reused, then folded) gives the same route.
	assert.deepEqual(foldEngine(folded, 'firefox', pass), folded);
	const green = { route: '/b', ok: true, dimensions: dims, failures: [] } as never;
	const stopped = foldEngine(green, 'webkit', { route: '/b', ok: false, failures: [], infrastructure: { cause: 'check timeout', message: 'incomplete: timed out after 3600 s' } } as never);
	assert.equal(stopped.ok, true, "the route's own verdict stands");
	assert.deepEqual(stopped.enginePasses, [{ engine: 'WebKit', finished: false, why: 'incomplete: timed out after 3600 s' }]);
	assert.equal(foldEngine(green, 'webkit', { route: '/b', ok: false, failures: [row('accepted', 'WebKit')].map((f) => ({ ...f, accepted: { reason: 'r', by: 'b', date: 'd' } })), engines: [] } as never).ok, true, 'an accepted engine row leaves the route green');
});


test("a check's reuse account: routes reused whole, and per stage the rows taken back of those the checked routes ran, from each route's tally line", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'stage-tally-'));
	try {
		const file = join(dir, 'shard-1', 'stage-reuse.jsonl');
		await mkdir(dirname(file), { recursive: true });
		await writeTally(file, '/a', undefined, { reused: ['load', 'menus'], observed: ['states'] }, true);
		await writeTally(file, '/b', undefined, { reused: [], observed: ['load', 'menus', 'states'] }, false);
		// A retry of /a: its last tally counts.
		await writeTally(file, '/a', undefined, { reused: ['load', 'menus', 'states'], observed: [] }, true);
		const lines = (await readFile(file, 'utf8')).split('\n').filter(Boolean).map((l) => JSON.parse(l));
		assert.equal(lines.length, 3);
		const account = checkReuseAccount([{ route: '/a' }, { route: '/b' }, { route: '/c', reused: { checkedAt: '2026-12-01' } }], lines);
		assert.deepEqual(account, {
			routes: { total: 3, whole: 1, checked: 2, answersChanged: 1 },
			stages: { load: { reused: 1, total: 2 }, menus: { reused: 1, total: 2 }, states: { reused: 1, total: 2 } },
		});
		assert.deepEqual(checkAccountLines(account), [
			'check: 1 of 3 routes reused whole (their HTML and code unchanged); 2 checked with stage rows kept',
			"  1 routes could not read their kept rows: the new app's server answers one of their GETs otherwise now",
			'  load: reused 1 of 2',
			'  menus: reused 1 of 2',
			'  states: reused 1 of 2',
		]);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
