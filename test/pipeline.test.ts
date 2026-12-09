import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { accountLines, auditCompare, auditPick, captureCosts, codeClosure, copiedParts, deal, importsOf, partsKeys, PLAN_ENTRIES, pruneStore, recordHits, refreshParts, report, reuseAccount, storeKeeps } from '../scripts/pipeline.ts';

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
	const root = join(import.meta.dirname, '..');
	const files = (await codeClosure(PLAN_ENTRIES.map((f) => join(root, f)))).map((f) => f.slice(root.length + 1));
	assert.ok(files.includes('src/plan/inventory.ts') && files.includes('src/cache/cli.ts') && files.includes('src/usage/index.ts'));
	assert.ok(!files.includes('src/cli.ts'));
	assert.ok(!files.includes('src/convert/index.ts') && !files.includes('src/convert/reveal.ts'), 'a change to the emit or the recorder keeps the plan');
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
	assert.deepEqual(account.routes, { total: 7, reused: 1 });
	assert.deepEqual(account.kinds, {
		captures: { total: 7, reused: 2, redone: { code: 1, page: 1, new: 1, lost: 1, rewritten: 1 } },
		toggles: { total: 3, reused: 2, redone: { given: 1 } },
	});
	assert.deepEqual(account.defects, ['/lost captures lost', '/rewritten captures rewritten']);
	const lines = accountLines(account);
	assert.equal(lines[0], 'convert: 1 of 7 routes reused every recording');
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
