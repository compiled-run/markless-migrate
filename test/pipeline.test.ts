import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { accountLines, auditCompare, auditKeptSide, isRecordingEntry, auditPick, captureCosts, carryDecision, carrySample, discardCarried, gatherStores, helpersChange, LINEAGE, mergeStore, paydownPick, splitRoutes, codeClosure, copiedParts, deal, importsOf, partsKeys, planCodeParts, pruneStore, recordHits, refreshParts, report, reuseAccount, type SavedStore, storeKeeps } from '../scripts/pipeline.ts';

async function tree(files: Record<string, string>): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), 'pipeline-'));
	for (const [path, text] of Object.entries(files)) {
		await mkdir(dirname(join(root, path)), { recursive: true });
		await writeFile(join(root, path), text);
	}
	return root;
}

test('a module loads what it imports, re-exports, imports dynamically or opens through import.meta.url, and nothing a string merely mentions', () => {
	const source = [
		`import { a } from './a.ts';`,
		`import type { B } from "../b.ts";`,
		`export * from './c.ts';`,
		`import './side.ts';`,
		`const d = await import('./d.ts');`,
		`const data = new URL('./data.json', import.meta.url);`,
		`import { x } from 'node:fs';`,
		`const generated = "import * as port0 from '\${from}/radix.ts'";`,
	].join('\n');
	assert.deepEqual(importsOf(source), ['./a.ts', '../b.ts', './c.ts', './side.ts', './d.ts', './data.json']);
});

test('a code closure follows relative imports through every file, once, and skips a directory URL and a missing file', async () => {
	const root = await tree({
		'src/entry.ts': `import './one.ts';\nconst parts = new URL('../parts/', import.meta.url);\nimport './gone.ts';`,
		'src/one.ts': `export * from './two.ts';\nimport '../parts/used.ts';`,
		'src/two.ts': `import './one.ts';`,
		'parts/used.ts': '',
		'parts/copied.ts': '',
	});
	const files = (await codeClosure([join(root, 'src/entry.ts')])).map((f) => f.slice(root.length + 1));
	assert.deepEqual(files, ['parts/used.ts', 'src/entry.ts', 'src/one.ts', 'src/two.ts']);
});

test('the base parts key ignores the bytes of a copied part but not whether it mounts, nor the bytes of a part the converter imports', async () => {
	const root = await tree({ 'parts/menu.ts': 'export function mount() { return 1; }\n', 'parts/clock.ts': 'export const A = 1;\n' });
	const converter = new Set([join(root, 'parts/clock.ts')]);
	const before = await partsKeys(join(root, 'parts'), converter);
	await writeFile(join(root, 'parts/menu.ts'), 'export function mount() { return 2; }\n');
	const edited = await partsKeys(join(root, 'parts'), converter);
	assert.equal(edited.base, before.base);
	assert.notEqual(edited.full, before.full);
	await writeFile(join(root, 'parts/menu.ts'), 'export const mount = () => 2;\n');
	assert.notEqual((await partsKeys(join(root, 'parts'), converter)).base, before.base, 'a port that stops mounting leaves the registries');
	await writeFile(join(root, 'parts/menu.ts'), 'export function mount() { return 1; }\n');
	await writeFile(join(root, 'parts/clock.ts'), 'export const A = 2;\n');
	assert.notEqual((await partsKeys(join(root, 'parts'), converter)).base, before.base, 'emit runs this part');
	await writeFile(join(root, 'parts/new.ts'), '');
	assert.notEqual((await partsKeys(join(root, 'parts'), converter)).full, before.full);
});

test('refreshing the copied parts makes the app hold what a new emit would copy, and leaves generated files alone', async () => {
	const root = await tree({
		'parts/radix/dialog.ts': 'old dialog',
		'parts/index.ts': 'index',
		'parts/choices.ts': 'the source choices',
		'app/lib/parts/radix/dialog.ts': 'old dialog',
		'app/lib/parts/index.ts': 'index',
		'app/lib/parts/choices.ts': 'export const CHOICES = {}',
		'app/lib/parts/registries/abc.ts': 'registry',
	});
	const list = await copiedParts(join(root, 'app'), join(root, 'parts'));
	assert.deepEqual(list, ['index.ts', 'radix/dialog.ts']);
	await writeFile(join(root, 'parts/radix/dialog.ts'), 'fixed dialog');
	await writeFile(join(root, 'parts/choices.ts'), 'changed source choices');
	assert.equal(await refreshParts(join(root, 'app'), join(root, 'parts'), list), 1);
	assert.equal(await readFile(join(root, 'app/lib/parts/radix/dialog.ts'), 'utf8'), 'fixed dialog');
	assert.equal(await readFile(join(root, 'app/lib/parts/choices.ts'), 'utf8'), 'export const CHOICES = {}');
	await assert.rejects(refreshParts(join(root, 'app'), join(root, 'parts'), ['gone.ts']), /needs a full emit/);
});

const KEY_A = 'A'.repeat(43);
const KEY_B = 'B'.repeat(43);
const KEY_C = 'C'.repeat(43);
const KEY_D = 'D'.repeat(43);

const visit = (route: string, page: string, kinds: Record<string, [string, string[]]>) => ({ route, page, kinds: Object.fromEntries(Object.entries(kinds).map(([k, [version, dirs]]) => [k, { version, dirs }])) });

test('a page is recorded already when its last visit was of the page it is now and every kind it had is there at its current version', async () => {
	const store = await tree({ [`captures/${KEY_A}/page.json`]: '{}', [`toggles/${KEY_B}/t.json`]: '{}', [`captures/${KEY_C}/page.json`]: '{}' });
	const versions = { captures: 'c1', toggles: 't2' };
	const visits = [
		visit('/a', 'page-a', { captures: ['c1', [KEY_A]], toggles: ['t2', [KEY_B]] }),
		visit('/stale', 'page-s', { captures: ['c1', [KEY_A]], toggles: ['t1', [KEY_B]] }),
		visit('/moved', 'page-old', { captures: ['c1', [KEY_C]] }),
		visit('/lost', 'page-l', { captures: ['c1', [KEY_D]] }),
	];
	const pages = new Map([
		['/a', 'page-a'],
		['/stale', 'page-s'],
		['/moved', 'page-new'],
		['/lost', 'page-l'],
		['/new', 'page-n'],
		['/down', 'unreachable-1234abcd'],
	]);
	assert.deepEqual(await recordHits(pages, store, versions, visits), { hits: ['/a'], misses: ['/stale', '/moved', '/lost', '/new', '/down'] });
	assert.deepEqual(await recordHits(pages, store, versions, []), { hits: [], misses: [...pages.keys()] }, 'a store with no visits (another format, or none) holds nothing');
});

test("pruning keeps every version the current pages' visits remember, another branch's or a revert's too, and drops every other recording and visit", async () => {
	const store = await tree({ [`captures/${KEY_A}/p.json`]: '', [`captures/${KEY_B}/p.json`]: '', [`toggles/${KEY_C}/p.json`]: '', [`toggles/${KEY_D}/p.json`]: '', 'captures/flat.json': '', 'visits/a.json': '{}', 'visits/gone.json': '{}', 'costs/x.json': '{}' });
	const versions = { captures: 'c1', toggles: 't2' };
	const pages = new Map([['/a', 'page-a']]);
	// /a's toggles were last recorded at t1 by code other than this run's (t2): kept for that code. /gone is no longer converted.
	const visits = [visit('/a', 'page-a', { captures: ['c1', [KEY_A]], toggles: ['t1', [KEY_C]] }), visit('/gone', 'page-g', { captures: ['c1', [KEY_B]] })];
	const keep = storeKeeps(pages, versions, visits);
	assert.deepEqual([...keep].sort(), [`captures/${KEY_A}`, `toggles/${KEY_C}`], 'a kind at another version is kept; a route no longer converted keeps nothing');
	assert.deepEqual(await pruneStore(store, Object.keys(versions), keep, pages, (route) => (route === '/a' ? 'a.json' : 'x.json')), { kept: 2, dropped: 3 });
	assert.deepEqual(await readdir(join(store, 'captures')), [KEY_A]);
	assert.deepEqual(await readdir(join(store, 'toggles')), [KEY_C]);
	assert.deepEqual(await readdir(join(store, 'visits')), ['a.json']);
	assert.deepEqual(await readdir(join(store, 'costs')), ['x.json'], 'what is not a recording stays');
	// Earlier versions a visit remembers are kept too.
	const remembered = [{ ...visit('/a', 'page-a', { captures: ['c2', [KEY_B]] }), earlier: { captures: [{ version: 'c1', dirs: [KEY_A] }], toggles: [{ version: 't1', dirs: [KEY_D] }] } }];
	assert.deepEqual([...storeKeeps(pages, versions, remembered)].sort(), [`captures/${KEY_A}`, `captures/${KEY_B}`, `toggles/${KEY_D}`]);
});

test("a page is held at a kind's current version whether its visit's last recording or an earlier one holds it: a run after another branch's records nothing again", async () => {
	const store = await tree({ [`captures/${KEY_A}/p.json`]: '', [`captures/${KEY_B}/p.json`]: '' });
	const pages = new Map([['/a', 'page-a']]);
	// Main recorded captures at c1 (KEY_A); a branch then recorded them at c2 (KEY_B) and its visit remembers c1.
	const afterBranch = [{ ...visit('/a', 'page-a', { captures: ['c2', [KEY_B]] }), earlier: { captures: [{ version: 'c1', dirs: [KEY_A] }] } }];
	assert.deepEqual(await recordHits(pages, store, { captures: 'c1' }, afterBranch), { hits: ['/a'], misses: [] }, "main's code finds its own recording");
	assert.deepEqual(await recordHits(pages, store, { captures: 'c2' }, afterBranch), { hits: ['/a'], misses: [] });
	assert.deepEqual(await recordHits(pages, store, { captures: 'c3' }, afterBranch), { hits: [], misses: ['/a'] }, 'a version no visit remembers is recorded');
});

test('pages are dealt into at most n shards, none empty, and none at all when every page is held', () => {
	assert.deepEqual(deal(['a', 'b', 'c'], 2), [['a', 'c'], ['b']]);
	assert.deepEqual(deal(['a'], 24), [['a']]);
	assert.deepEqual(deal([], 24), []);
});

test("pages are packed longest first by their last capture's cost, so no shard is left with every slow page", async () => {
	const costs = new Map([['/docs/a', 900], ['/docs/b', 100], ['/docs/c', 400], ['/docs/d', 400], ['/docs/e', 300]]);
	const shards = deal(['/docs/a', '/docs/b', '/docs/c', '/docs/d', '/docs/e', '/new'], 2, costs);
	assert.deepEqual(shards.map((s) => s.reduce((sum, r) => sum + (costs.get(r) ?? 400), 0)).sort(), [1200, 1300]);
	const store = await mkdtemp(join(tmpdir(), 'pipeline-costs-'));
	try {
		await mkdir(join(store, 'costs'));
		await writeFile(join(store, 'costs', 'a.json'), JSON.stringify({ route: '/docs/a', seconds: 900 }));
		await writeFile(join(store, 'costs', 'broken.json'), '{');
		assert.deepEqual([...(await captureCosts(store))], [['/docs/a', 900]]);
		assert.deepEqual([...(await captureCosts(join(store, 'none')))], []);
	} finally {
		await rm(store, { recursive: true, force: true });
	}
});

test('the report gives each stage its wall time from first start to last end, its runner time, its receipts, and the run end to end', () => {
	const job = (name: string, start: string, end: string, conclusion = 'success') => ({ name, conclusion, started_at: `2026-10-30T10:${start}Z`, completed_at: `2026-10-30T10:${end}Z` });
	const text = report(
		[
			{ stage: 'capture', hits: 1020, misses: 10 },
			{ stage: 'build', hit: 'no', seconds: 300 },
		],
		[job('prepare', '00:00', '04:00'), job('capture (1)', '04:10', '09:10'), job('capture (2)', '04:10', '07:10'), { name: 'emit', conclusion: 'skipped', started_at: null, completed_at: null }, job('build', '09:20', '19:20'), job('check / check (1)', '20:00', '30:00')],
	);
	assert.match(text, /^End to end: 30:00 /);
	assert.match(text, /\| capture \| 5:00 \| 2 jobs, 8:00 \| success \| hits 1020, misses 10 \|/);
	assert.match(text, /\| emit \| – \| – \| skipped \|/);
	assert.match(text, /\| build \| 10:00 \| 10:00 \| success \| hit no, seconds 300 \|/);
	assert.match(text, /\| check \| 10:00 \|/);
	assert.match(text, /\| deploy \| – \| – \| not in this run \|/);
});

test("the plan's key reads the planner's code, not the CLI that hands it its arguments", async () => {
	const files = new Set((await planCodeParts()).map(([name]) => name.split(' ')[2]));
	assert.ok(files.has('src/plan/inventory.ts') && files.has('src/cache/cli.ts') && files.has('src/usage/scan.ts'));
	assert.ok(!files.has('src/cli.ts'));
	assert.ok(!files.has('src/convert/index.ts') && !files.has('src/convert/reveal.ts'), 'a change to the emit or the recorder keeps the plan');
	assert.ok(!(await planCodeParts()).some(([name]) => name === 'unresolved'), 'every load the plan makes is found');
});

test("a convert's reuse account: per kind reused N of M and why each other was made again; a lost or rewritten recording under an unchanged key is a defect", () => {
	const versions = { captures: 'c2', toggles: 't1' };
	const pages = new Map([
		['/kept', 'p'],
		['/code', 'p'],
		['/page', 'p2'],
		['/new', 'p'],
		['/given', 'p'],
		['/lost', 'p'],
		['/rewritten', 'p'],
		['/failed', 'p'],
	]);
	const before = [
		visit('/kept', 'p', { captures: ['c2', ['k1']], toggles: ['t1', ['k2']] }),
		visit('/code', 'p', { captures: ['c1', ['old']], toggles: ['t1', ['k3']] }),
		visit('/page', 'p', { captures: ['c2', ['k4']] }),
		visit('/given', 'p', { captures: ['c2', ['k5']], toggles: ['t1', ['g-old']] }),
		visit('/lost', 'p', { captures: ['c2', ['gone']] }),
		visit('/rewritten', 'p', { captures: ['c2', ['k6']] }),
		visit('/failed', 'p', { captures: ['c2', ['k7']] }),
	];
	const beforeDirs = new Set(['captures/k1', 'toggles/k2', 'captures/old', 'toggles/k3', 'captures/k4', 'captures/k5', 'toggles/g-old', 'captures/k6', 'captures/k7']);
	const after = [
		visit('/kept', 'p', { captures: ['c2', ['k1']], toggles: ['t1', ['k2']] }),
		visit('/code', 'p', { captures: ['c2', ['new-c']], toggles: ['t1', ['k3']] }),
		visit('/page', 'p2', { captures: ['c2', ['new-p']] }),
		visit('/new', 'p', { captures: ['c2', ['new-n']] }),
		visit('/given', 'p', { captures: ['c2', ['k5']], toggles: ['t1', ['g-new']] }),
		visit('/lost', 'p', { captures: ['c2', ['gone']] }),
		visit('/rewritten', 'p', { captures: ['c2', ['k6']] }),
		// A route whose capture failed keeps its last visit, of another page: not counted.
		visit('/failed', 'old', { captures: ['c2', ['k7']] }),
	];
	const written = ['captures/new-c/a.json', 'captures/new-p/a.json', 'captures/new-n/a.json', 'toggles/g-new/a.json', 'captures/gone/a.json', 'captures/k6/a.json', 'visits/x.json', 'costs/y.json'];
	const account = reuseAccount({ pages, versions, before, beforeDirs, after, written });
	assert.deepEqual(account.routes, { total: 7, reused: 1, carried: 0, recorded: 6 });
	assert.deepEqual(account.kinds, {
		captures: { total: 7, reused: 2, carried: 0, redone: { code: 1, page: 1, new: 1, lost: 1, rewritten: 1 } },
		toggles: { total: 3, reused: 2, carried: 0, redone: { given: 1 } },
	});
	assert.deepEqual(account.defects, ['/lost captures lost', '/rewritten captures rewritten']);
	const lines = accountLines(account);
	assert.equal(lines[0], 'convert: reused 1 of 7 routes, carried 0 (held, some recordings carried, not re-observed), re-recorded 6');
	assert.ok(lines.includes('  toggles: reused 2 of 3; made again: given 1'));
	assert.ok(lines.includes('  DEFECT, made again under an unchanged key: /lost captures lost'));
	// Nothing made again: no defect.
	assert.deepEqual(reuseAccount({ pages: new Map([['/kept', 'p']]), versions, before, beforeDirs, after, written: [] }).defects, []);
});

test('the reuse audit picks a seeded 5 percent of the routes reused whole, at least one, the same for the same run', () => {
	const routes = Array.from({ length: 575 }, (_, i) => `/r${i}`);
	const a = auditPick(routes, 'run-1');
	assert.equal(a.length, 29);
	assert.deepEqual(auditPick(routes, 'run-1'), a);
	assert.notDeepEqual(auditPick(routes, 'run-2'), a, 'another run audits other routes');
	assert.ok(a.every((r) => routes.includes(r)));
	assert.deepEqual(auditPick(['/only'], 'x'), ['/only']);
	assert.deepEqual(auditPick([], 'x'), []);
});

test('the reuse audit names each recording made again from nothing that differs from the kept one under the same key', async () => {
	const visitFile = (route: string) => `${route.replace(/\W/g, '_')}.json`;
	const store = async (files: Record<string, string>, visits: ReturnType<typeof visit>[]) => tree({ ...files, ...Object.fromEntries(visits.map((v) => [`visits/${visitFile(v.route)}`, JSON.stringify(v)])) });
	const kept = await store({ [`captures/${KEY_A}/p.json`]: '{"a":1}', [`toggles.captureToggles/${KEY_B}/t.json`]: '{"t":1}', [`captures/${KEY_C}/p.json`]: '{"c":1}' }, [visit('/same', 'p', { captures: ['c1', [KEY_A]], 'toggles.captureToggles': ['t1', [KEY_B]] }), visit('/differs', 'p', { captures: ['c1', [KEY_C]] })]);
	const fresh = await store({ [`captures/${KEY_A}/p.json`]: '{"a":1}', [`toggles.captureToggles/${KEY_B}/t.json`]: '{"t":1}', [`captures/${KEY_C}/p.json`]: '{"c":2}' }, [visit('/same', 'p', { captures: ['c1', [KEY_A]], 'toggles.captureToggles': ['t1', [KEY_B]] }), visit('/differs', 'p', { captures: ['c1', [KEY_C]] }), visit('/given', 'p', { captures: ['c1', [KEY_D]] })]);
	const keptGiven = await store({}, [visit('/given', 'p', { captures: ['c1', [KEY_A]] })]);
	try {
		assert.deepEqual(await auditCompare(fresh, kept, ['/same'], visitFile), []);
		assert.deepEqual(await auditCompare(fresh, kept, ['/differs'], visitFile), [`/differs captures ${KEY_C}/p.json differs`]);
		assert.deepEqual(await auditCompare(fresh, keptGiven, ['/given'], visitFile), [`/given captures handed other data: directories ${KEY_D} now, ${KEY_A} kept`]);
		assert.deepEqual(await auditCompare(fresh, kept, ['/missing'], visitFile), ['/missing - not recorded again']);
	} finally {
		for (const d of [kept, fresh, keptGiven]) await rm(d, { recursive: true, force: true });
	}
});

test("the reuse audit compares a palette's choices recorded here alone with the copy the whole-site convert made on another route, and names what it cannot compare apart", async () => {
	const visitFile = (route: string) => `${route.replace(/\W/g, '_')}.json`;
	const store = async (files: Record<string, string>, visits: ReturnType<typeof visit>[]) => tree({ ...files, ...Object.fromEntries(visits.map((v) => [`visits/${visitFile(v.route)}`, JSON.stringify(v)])) });
	// The whole-site convert chose the palette (KEY_B) on /a, the first route by path that shows it; /b shows it too, and
	// its own palette (KEY_A) was chosen on /b. /c's palette (KEY_C) was chosen on a route the store holds under its key only.
	const kept = await store({ [`choices/${KEY_A}/o.json`]: '{"a":1}', [`choices/${KEY_B}/o.json`]: '{"b":1}' }, [visit('/a', 'p', { choices: ['v1', [KEY_B]] }), visit('/b', 'p', { choices: ['v1', [KEY_A]] }), visit('/c', 'p', { captures: ['c1', [KEY_D]] })]);
	const fresh = await store({ [`choices/${KEY_A}/o.json`]: '{"a":1}', [`choices/${KEY_B}/o.json`]: '{"b":2}', [`choices/${KEY_C}/o.json`]: '{"c":1}' }, [visit('/b', 'p', { choices: ['v1', [KEY_A, KEY_B]] }), visit('/c', 'p', { choices: ['v1', [KEY_C]] }), visit('/a', 'p', { choices: ['v1', []] })]);
	try {
		const notes: string[] = [];
		// Run 49036467520 counted /c "not kept at this version" and /b "handed other data", though neither key missed anything.
		assert.deepEqual(await auditCompare(fresh, kept, ['/b', '/c'], visitFile, notes), [`/b choices ${KEY_B}/o.json differs`]);
		assert.deepEqual(notes, [`/c choices ${KEY_C}: recorded here alone; a whole-site convert records it on the first route by path that shows it, so the kept store holds it there, under that route's key`]);
		assert.deepEqual(await auditCompare(fresh, kept, ['/a'], visitFile), [`/a choices handed other data: directories ${KEY_B} kept and not made again`]);
	} finally {
		for (const d of [kept, fresh]) await rm(d, { recursive: true, force: true });
	}
});

test('carrying: a kind whose shared helpers alone changed is pending; its stratified sample decides; a carried recording is counted apart and paid down', () => {
	const routes = Array.from({ length: 60 }, (_, i) => `/r${String(i).padStart(2, '0')}`);
	const pages = new Map(routes.map((r) => [r, 'p']));
	// Every route held captures at c1 (core K) and toggles at t1; captures is now c2 with the same core K, toggles unchanged.
	const visits = routes.map((r, i) => ({ route: r, page: 'p', kinds: { captures: { version: 'c1', dirs: [`a${i}`], core: 'K' }, toggles: { version: 't1', dirs: [`b${i}`], core: 'T' }, ...(i < 12 ? { clock: { version: 'k1', dirs: [`k${i}`], core: 'C' } } : {}) } }));
	const split = splitRoutes({ pages, versions: { captures: 'c2', toggles: 't1', clock: 'k2' }, cores: { captures: 'K', toggles: 'T', clock: 'C2' }, visits, exists: () => true, seed: 's' });
	assert.deepEqual(split.misses, routes.slice(0, 12), 'clock changed in its core: those routes are recorded again');
	assert.deepEqual(split.pending, routes.slice(12));
	assert.equal(split.sample.captures?.length, 10, 'a tenth of 48 is under 10: 10');
	assert.equal(carrySample(21), 21);
	assert.equal(carrySample(22), 10);
	assert.equal(carrySample(300), 30);
	// The sample converted the same: every other pending route carries captures from c1.
	const same = carryDecision(split, new Set());
	assert.deepEqual(same.denied, []);
	assert.equal(Object.keys(same.carry).length, 48 - 10);
	assert.ok(Object.values(same.carry).every((k) => k.captures === 'c1'));
	// One sampled route converted otherwise: captures is stale on every route.
	const differ = carryDecision(split, new Set([split.sample.captures![0]!]));
	assert.deepEqual(differ.denied, ['captures']);
	assert.deepEqual(differ.carry, {});
	assert.equal(differ.record.length, 48 - 10);
	// Next run: carried entries are held, counted as carried, and 5 percent of them are paid down.
	const next = routes.slice(12).map((r, i) => ({ route: r, page: 'p', kinds: { captures: { version: 'c2', dirs: [`a${i}`], core: 'K', carried: { from: 'c1', helpers: 'shared helpers changed: src/check/browser.ts openPage' } }, toggles: { version: 't1', dirs: [`b${i}`], core: 'T' } } }));
	const held = splitRoutes({ pages: new Map(routes.slice(12).map((r) => [r, 'p'])), versions: { captures: 'c2', toggles: 't1' }, cores: { captures: 'K', toggles: 'T' }, visits: next, exists: () => true, seed: 't' });
	assert.equal(held.hits.length, 48);
	assert.equal(held.carried.length, 48);
	assert.equal(paydownPick(held.carried, 't').length, 3);
	assert.notDeepEqual(paydownPick(held.carried, 't'), paydownPick(held.carried, 'u'), 'another run pays down other recordings');
	// A recorder's own change is never carried: another core.
	const own = splitRoutes({ pages: new Map([['/r12', 'p']]), versions: { captures: 'c3', toggles: 't1' }, cores: { captures: 'K2', toggles: 'T' }, visits: next, exists: () => true, seed: 't' });
	assert.deepEqual(own.misses, ['/r12']);
	assert.deepEqual(helpersChange({ a: '1', b: '2' }, { a: '1', b: '3', c: '4' }), 'shared helpers changed: b, c');
	assert.match(helpersChange(undefined, {}), /not kept/);
});

test('a paid-down carried recording that converts otherwise discards every carried recording of its kind', async () => {
	const visitFile = (route: string) => `${route.slice(1)}.json`;
	const carried = { from: 'c1', helpers: 'x' };
	const store = await tree({
		'visits/a.json': JSON.stringify({ route: '/a', page: 'p', kinds: { captures: { version: 'c2', dirs: ['d'], carried }, toggles: { version: 't', dirs: ['e'] } } }),
		'visits/b.json': JSON.stringify({ route: '/b', page: 'p', kinds: { captures: { version: 'c2', dirs: ['f'], carried } } }),
		'visits/c.json': JSON.stringify({ route: '/c', page: 'p', kinds: { captures: { version: 'c2', dirs: ['g'] } } }),
	});
	try {
		assert.equal(await discardCarried(store, ['/a'], visitFile), 2);
		const read = async (n: string) => JSON.parse(await readFile(join(store, 'visits', n), 'utf8'));
		assert.deepEqual(Object.keys((await read('a.json')).kinds), ['toggles']);
		assert.deepEqual(Object.keys((await read('b.json')).kinds), []);
		assert.deepEqual(Object.keys((await read('c.json')).kinds), ['captures'], 'a recording that was not carried stays');
	} finally {
		await rm(store, { recursive: true, force: true });
	}
});

test("two runs saving the store one after the other keep both runs' recordings: the later merges the earlier's in", async () => {
	const visitA = (kinds: Record<string, [string, string[]]>) => JSON.stringify(visit('/a', 'p', kinds));
	const mine = await tree({ [`captures/${KEY_A}/p.json`]: '1', 'visits/a.json': visitA({ captures: ['c2', [KEY_A]] }) });
	const theirs = await tree({ [`captures/${KEY_B}/p.json`]: '2', [`toggles/${KEY_C}/t.json`]: '3', 'visits/a.json': visitA({ captures: ['c1', [KEY_B]], toggles: ['t1', [KEY_C]] }), 'visits/b.json': JSON.stringify(visit('/b', 'p', { captures: ['c1', [KEY_D]] })) });
	try {
		assert.deepEqual(await mergeStore(mine, theirs), { dirs: 2, visits: 2 });
		assert.deepEqual((await readdir(join(mine, 'captures'))).sort(), [KEY_A, KEY_B].sort());
		const a = JSON.parse(await readFile(join(mine, 'visits', 'a.json'), 'utf8'));
		assert.deepEqual(a.kinds, { captures: { version: 'c2', dirs: [KEY_A] } }, "this run's recording stays the one named");
		assert.deepEqual(a.earlier, { captures: [{ version: 'c1', dirs: [KEY_B] }], toggles: [{ version: 't1', dirs: [KEY_C] }] }, "the other run's are remembered, so prune keeps them");
		assert.ok(existsSync(join(mine, 'visits', 'b.json')), 'a route only the other run recorded comes over');
		assert.deepEqual(await mergeStore(mine, theirs), { dirs: 0, visits: 0 }, 'merging again takes nothing');
	} finally {
		for (const d of [mine, theirs]) await rm(d, { recursive: true, force: true });
	}
});

// Saved stores as an artifact registry: each run saves its own copy, never overwriting another's (Actions artifacts).
async function registry() {
	const root = await mkdtemp(join(tmpdir(), 'pipeline-saved-'));
	const saved: SavedStore[] = [];
	let clock = 0;
	return {
		root,
		saved,
		save: async (run: string, store: string) => {
			await cp(store, join(root, run), { recursive: true });
			saved.push({ run, created: `2026-12-10T00:00:${String(clock++).padStart(2, '0')}Z`, artifact: `art-${run}` });
		},
		read: async (s: SavedStore, into: string) => cp(join(root, s.run), into, { recursive: true }),
		fetch: async (s: SavedStore) => join(root, s.run),
	};
}

const holds = async (store: string) => ({ dirs: (await readdir(join(store, 'captures')).catch(() => [] as string[])).sort(), visits: (await readdir(join(store, 'visits')).catch(() => [] as string[])).sort() });

test("two runs saving the store at once lose neither run's captures: the next run gathers both", async () => {
	const reg = await registry();
	const work = await mkdtemp(join(tmpdir(), 'pipeline-runs-'));
	try {
		const base = await tree({ [`captures/${KEY_A}/p.json`]: '1', 'visits/a.json': JSON.stringify(visit('/a', 'p', { captures: ['c1', [KEY_A]] })) });
		await gatherStores(base, reg.saved, reg.fetch, { own: '1' });
		await reg.save('1', base);
		// Runs 2 and 3 both start from run 1's store and record one route each.
		const [two, three] = [join(work, '2'), join(work, '3')];
		const from = reg.saved[0]!;
		for (const [dir, key, name, route] of [[two, KEY_B, 'b.json', '/b'], [three, KEY_C, 'c.json', '/c']] as const) {
			await reg.read(from, dir);
			await mkdir(join(dir, 'captures', key), { recursive: true });
			await writeFile(join(dir, 'captures', key, 'p.json'), route);
			await writeFile(join(dir, 'visits', name), JSON.stringify(visit(route, 'p', { captures: ['c1', [key]] })));
		}
		// Both save at once: each gathers before either has saved, so neither sees the other, and each saves its own store.
		const seen = [...reg.saved];
		assert.deepEqual((await gatherStores(two, seen, reg.fetch, { from, own: '2' })).merged, []);
		assert.deepEqual((await gatherStores(three, seen, reg.fetch, { from, own: '3' })).merged, []);
		await reg.save('2', two);
		await reg.save('3', three);
		// The next run reads the newest store (run 3's) and gathers run 2's, which nothing has merged yet.
		const four = join(work, '4');
		const newest = reg.saved[2]!;
		await reg.read(newest, four);
		const gathered = await gatherStores(four, reg.saved, reg.fetch, { from: newest, own: '4' });
		assert.deepEqual(gathered.merged, ['2']);
		assert.deepEqual(await holds(four), { dirs: [KEY_A, KEY_B, KEY_C].sort(), visits: ['a.json', 'b.json', 'c.json'] }, "both runs' captures are there");
		assert.deepEqual(gathered.lineage.runs, ['1', '2', '3', '4']);
		await reg.save('4', four);
		// Run 4's store holds every saved store: the run after it merges nothing.
		const five = join(work, '5');
		await reg.read(reg.saved[3]!, five);
		assert.deepEqual((await gatherStores(five, reg.saved, reg.fetch, { from: reg.saved[3]! })).merged, []);
	} finally {
		for (const d of [reg.root, work]) await rm(d, { recursive: true, force: true });
	}
});

test('a store saved before lineages were kept holds every store saved up to it; a run with no store gathers the newest first, and that covers the rest', async () => {
	const reg = await registry();
	const work = await mkdtemp(join(tmpdir(), 'pipeline-runs-'));
	try {
		for (const [run, key, name] of [['1', KEY_A, 'a.json'], ['2', KEY_B, 'b.json']] as const) {
			const store = await tree({ [`captures/${key}/p.json`]: run, [`visits/${name}`]: JSON.stringify(visit(`/${name[0]}`, 'p', { captures: ['c1', [key]] })) });
			await reg.save(run, store);
			await rm(store, { recursive: true, force: true });
		}
		// Run 2's store has no lineage: it claims run 1's (merged when it saved), so reading it gathers nothing.
		const three = join(work, '3');
		await reg.read(reg.saved[1]!, three);
		assert.ok(!existsSync(join(three, LINEAGE)));
		assert.deepEqual((await gatherStores(three, reg.saved, reg.fetch, { from: reg.saved[1]! })).merged, []);
		// A run that read no store (fresh) gathers only the newest; its claim covers run 1.
		const fresh = join(work, 'fresh');
		const got = await gatherStores(fresh, reg.saved, reg.fetch, { own: '9' });
		assert.deepEqual(got.merged, ['2']);
		assert.deepEqual(JSON.parse(await readFile(join(fresh, LINEAGE), 'utf8')), got.lineage);
		assert.deepEqual(got.lineage.runs, ['2', '9']);
	} finally {
		for (const d of [reg.root, work]) await rm(d, { recursive: true, force: true });
	}
});

test("the audit's kept side: the kept store's recordings with the fresh store's bookkeeping, so the two converts differ in the recordings alone", async () => {
	const fresh = await tree({ 'captures/F/p.json': 'fresh', 'captures/K/p.json': 'fresh K', 'choices/C/c.json': 'fresh choice', 'visits/a.json': 'fresh visit', 'sources.json': 'fresh sources', 'readme.json': 'fresh readme', 'shared-css.json': 'fresh css', 'costs/a.json': 'fresh cost', 'prerender/x': 'fresh' });
	const kept = await tree({ 'captures/K/p.json': 'kept', 'toggles.captureCharts/K/c.json': 'kept chart', 'visits/a.json': 'kept visit', 'sources.json': 'kept sources', 'readme.json': 'kept readme', 'shared-css.json': 'kept css', 'helpers/v.json': 'kept helpers' });
	const out = join(await tree({}), 'side');
	try {
		assert.deepEqual(await auditKeptSide(fresh, kept, out), { recordings: ['captures', 'sources.json', 'toggles.captureCharts', 'visits'], fromFresh: 2 });
		const read = (f: string) => readFile(join(out, f), 'utf8');
		assert.equal(await read('captures/K/p.json'), 'kept', 'a key both hold is the kept recording');
		assert.equal(await read('captures/F/p.json'), 'fresh', 'a key the kept store never held is the fresh recording, read rather than recorded live');
		assert.equal(await read('choices/C/c.json'), 'fresh choice');
		assert.equal(await read('visits/a.json'), 'kept visit');
		assert.equal(await read('sources.json'), 'kept sources');
		assert.equal(await read('readme.json'), 'fresh readme', "the convert's bookkeeping is the fresh side's");
		assert.equal(await read('shared-css.json'), 'fresh css');
		assert.equal(await read('costs/a.json'), 'fresh cost');
		assert.ok(!existsSync(join(out, 'helpers')), "the kept store's helper hashes are bookkeeping too");
	} finally {
		for (const d of [fresh, kept, dirname(out)]) await rm(d, { recursive: true, force: true });
	}
});

test('what the audit counts as a recording is what the store itself empties when its format changes (record-key.ts RecordDirs.open)', async () => {
	const { RecordDirs } = await import('../src/convert/record-key.ts');
	const store = await tree({ 'format.json': JSON.stringify({ version: -1 }), 'captures/K/p.json': '1', 'visits/a.json': '{}', 'toggles.captureCharts/K/c.json': '1', 'costs/a.json': '1', 'prerender/x': '1', 'helpers/v.json': '1', 'sources.json': '{}', 'readme.json': '{}', 'shared-css.json': '{}', 'report.json': '{}' });
	try {
		const before = await readdir(store, { withFileTypes: true });
		await RecordDirs.open(store, {});
		const left = new Set(await readdir(store));
		for (const entry of before) assert.equal(left.has(entry.name), !isRecordingEntry(entry.name, entry.isDirectory()), entry.name);
	} finally {
		await rm(store, { recursive: true, force: true });
	}
});
