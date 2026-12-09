import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { PNG } from 'pngjs';
import { paritySettings, useKey, type ParityOriginal } from '../src/check/control-parity.ts';
import type { ParityControl } from '../src/check/control-parity-compare.ts';
import { CANARY_JOBS, CANARY_RUNS, CANARY_SHARDS, canary, canaryDir, canaryJobDir, canaryVerdict, differences, diffTable, families, same } from '../src/data/original/canary.ts';
import { BUCKETS, bucketOf, conditionsId, keys, ownersDigest, parityKey, producedWith, SAMPLES, type Conditions, type Manifest, type Table } from '../src/data/original/dataset.ts';
import { readLock } from '../src/data/original/lock.ts';
import { writeObserved, type ObservedRoute, type ProbesOriginal, type RouteObservation } from '../src/data/original/produce.ts';
import type { SideEnv } from '../src/check/browser.ts';
import { controlKey } from '../src/check/probes-compare.ts';
import { probesAsked, sequencesFor, type OldSequence } from '../src/check/probes.ts';
import { digest } from '../src/data/codec.ts';
import { CHECK_READS, openOriginal, originalAnswers, originalJourneys, originalLoads, originalParity, originalProbes, originalRoute, originalShortcuts, originalStates } from '../src/data/original/read.ts';
import { mergeDatasets } from '../src/data/original/merge.ts';
import { commitDataset, Dataset, DatasetError, DatasetWriter, filesFor, mergeParts, MissingRow, type ProducerVersions } from '../src/data/original/store.ts';
import { shardProblem, shardRoutes, staleTables, upstreamOf } from '../src/data/original/run-produce.ts';

const conditions: Conditions = {
	viewports: [
		{ name: 'desktop', width: 1280, height: 800, isMobile: false },
		{ name: 'mobile', width: 390, height: 844, isMobile: true },
	],
	freeze: false,
	block: { add: [], allow: [] },
	sendWrites: true,
	serverClock: false,
	journeys: { maxJourneys: 4 },
	switched: [],
	role: null,
};

const versions = async (): Promise<ProducerVersions> => (await readLock()).producers;
const ORIGINAL = 'a'.repeat(64);

const step = (line: string, ms: number) => ({ url: '/', added: [line], removed: [], requests: [], errors: [], announcements: [], focus: 'body', navigated: false, reaction: { answeredMs: ms, regions: [] } });

function observation(route: string): RouteObservation {
	const page = (n: number) => ({ aria: `tree ${route}`, text: [`text ${n % 2}`], screenshot: Buffer.from(`png ${route} ${n}`), elements: [], seo: {}, fonts: [], weight: { downloaded: 1, source: 1, executed: n } });
	const capture = (n: number) => ({ origin: 'http://old', http: { status: 200, chain: [{ url: route, status: 200 }] }, pages: { desktop: page(n), mobile: page(n + 10) } });
	const button = { id: 1, role: 'button', name: 'A', tag: 'button', text: 'A', path: 'button "A"', box: { x: 0, y: 0, width: 10, height: 10 }, style: { color: 'red' } };
	const hovered = { ...button, style: { color: 'green' } };
	const plain = [
		{ name: 'click A', steps: [{ action: 'click', target: { role: 'button', name: 'A' } }], expected: [step('a', 10)] },
		{ name: 'click Theme', steps: [{ action: 'click', target: { role: 'button', name: 'Theme' } }], cycle: [], expected: [step('theme', 12)] },
	];
	const run = (k: number) => plain.map((_, j) => [step(`r${k}j${j}`, 20 + k)]);
	return {
		route: { kind: 'page', status: 200, contentType: 'text/html', chain: [{ url: route, status: 200 }] },
		served: { http: { status: 200, chain: [{ url: route, status: 200 }] }, html: Buffer.from(`<html>${route}</html>`) },
		viewports: ['desktop', 'mobile'],
		states: {
			viewport: 'desktop',
			sources: digest([]),
			base1: [button],
			noise: [{ element: button, props: new Set(['color']) }],
			states: [
				{ label: ':hover on button', kind: 'pseudo', state: { kind: 'pseudo', pseudo: 'hover', target: 'button', label: ':hover on button' }, targets: [0], containers: [], s1: [hovered], s2: [hovered], answers: new Map([[1, { color: { rule: 0, value: 'green' } }]]), images: [[], []], shots: [Buffer.from(`hover ${route} 1`), Buffer.from(`hover ${route} 2`)] },
				{ label: ':checked on input', kind: 'property', skipped: ':checked on input: no visible element on the page matches it on both sides' },
			],
		},
		shortcuts: {
			viewport: 'desktop',
			declared: [{ text: 'Control+K', keys: ['ControlOrMeta+k'], where: 'button "Search"', how: 'aria-keyshortcuts' }],
			unread: ['"Fn" on the page'],
			pressed: [{ shortcut: { text: 'Control+K', keys: ['ControlOrMeta+k'], where: 'button "Search"', how: 'aria-keyshortcuts' }, olds: [1, 2].map((n) => ({ from: `http://old${route}`, url: `http://old${route}`, added: [`dialog "Search" ${n}`], removed: [] })) }],
		},
		loads: { samples: [capture(1), capture(2), capture(3)], loads: [`http://old${route}`], answers: [{ url: 'https://api.github.com/repos/x', status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from('{"stars":1}') }] },
		journeys: {
			explored: { journeys: plain, elements: [{ element: 'button "A"', signature: 'main|button|A|0', layout: false, by: 'click A' }], skipped: 0, deferred: [{ journey: { name: 'delete', steps: [] }, signature: 'main|button|Delete|0' }], arrival: { entry: '/docs', link: { role: 'link', name: route } } },
			replays: { plain: [plain.map((j) => j.expected), run(1), run(2)], risky: [[[step('gone', 5)]], [[step('gone', 6)]]], dark: [[[step('dark', 7)]], [[step('dark', 8)]]], arrival: [[[step('arrived', 9)]], [[step('arrived', 10)]]] },
			arrival: [{ name: 'click A, after arriving', steps: [], start: '/docs' }],
		},
	} as unknown as RouteObservation;
}

async function produced(routes: readonly string[], extra?: (route: string) => Partial<ObservedRoute>): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'mm-original-'));
	const v = await versions();
	const half = Math.ceil(routes.length / 2);
	for (const [shard, part] of [routes.slice(0, half), routes.slice(half)].entries()) {
		const writer = new DatasetWriter(dir, { site: 'test', originalId: ORIGINAL, conditions, versions: v, routes, runner: 'test', shard: String(shard) });
		for (const route of part) await writeObserved(writer, route, { ...observation(route), ...extra?.(route) });
		await writer.close();
	}
	await commitDataset(dir);
	return dir;
}

test("a route's observations of the original read back as the old half a live check would have held", async () => {
	const routes = ['/', '/docs', '/docs/components/button', '/blocks'];
	const dir = await produced(routes);
	try {
		const dataset = await Dataset.open(dir, { originalId: ORIGINAL, conditions, versions: await versions(), tables: ['loads', 'journeys', 'replays', 'forced_states'] });
		for (const route of routes) {
			const seen = observation(route);
			assert.equal(originalRoute(dataset, route).kind, 'page');
			const loads = originalLoads(dataset, route, conditions.viewports);
			assert.deepEqual(loads.olds, seen.loads.samples);
			assert.ok(Buffer.isBuffer(loads.olds[0]!.pages.desktop!.screenshot), 'a screenshot is bytes again');
			assert.deepEqual(loads.loads, seen.loads.loads);
			assert.deepEqual(loads.answers, seen.loads.answers);
			const light = originalLoads(dataset, route, conditions.viewports.slice(0, 1));
			assert.deepEqual(Object.keys(light.olds[0]!.pages), ['desktop'], 'a light page has its first viewport alone');
			const journeys = originalJourneys(dataset, route);
			assert.deepEqual(journeys.explored, seen.journeys!.explored);
			assert.equal(journeys.explored.journeys[0]!.expected, journeys.runs[0]![0], "the recorded run is the exploration's own, as live");
			assert.deepEqual(journeys.runs, seen.journeys!.replays.plain);
			assert.equal(journeys.runs.length, SAMPLES.plain);
			assert.deepEqual([journeys.oldRisky, journeys.oldRiskyAgain], seen.journeys!.replays.risky);
			assert.deepEqual(journeys.dark, seen.journeys!.replays.dark);
			assert.deepEqual(journeys.arrival, { journeys: seen.journeys!.arrival, runs: seen.journeys!.replays.arrival });
			const states = originalStates(dataset, route, 'desktop', []);
			assert.deepEqual(states, seen.states);
			assert.ok(states.noise[0]!.props instanceof Set, 'the noise reads back as a set of properties');
			assert.ok(Buffer.isBuffer(states.states[0] && 'shots' in states.states[0] ? states.states[0].shots![0] : undefined), "a state's shot is bytes again");
			assert.throws(() => originalStates(dataset, route, 'desktop', [{ url: '/other.css', text: 'a {}' }]), DatasetError, 'states found in other stylesheets than the stored loads hold are not read');
			assert.deepEqual(originalShortcuts(dataset, route, 'desktop'), seen.shortcuts);
			assert.throws(() => originalShortcuts(dataset, route, 'mobile'), MissingRow, 'a dataset holding the table answers for every route it holds, or says it lacks the row');
		}
		assert.ok(CHECK_READS.includes('forced_states'), "a check refuses a dataset whose forced states are another producer version's");
		assert.equal(originalAnswers(dataset, routes).length, 1, 'one third-party answer, however many routes read it');
		assert.throws(() => dataset.row('loads', '/nowhere', keys.load('/nowhere', ['desktop', 'mobile'], 0)), DatasetError, 'a route the dataset does not hold is never read');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('a dataset is read only by a check of the same original, conditions and producer versions, and only once committed', async () => {
	const dir = await produced(['/']);
	try {
		const v = await versions();
		await assert.rejects(Dataset.open(dir, { originalId: 'b'.repeat(64), conditions, versions: v, tables: ['loads'] }), /original aaaaaaaaaaaa, not bbbbbbbbbbbb/);
		await assert.rejects(Dataset.open(dir, { conditions: { ...conditions, sendWrites: false }, versions: v, tables: ['loads'] }), /other conditions .*sendWrites/);
		await assert.rejects(Dataset.open(dir, { conditions, versions: { ...v, loads: { ...v.loads, version: v.loads.version + 1 } }, tables: ['loads'] }), new RegExp(`producer version ${v.loads.version}; this checker reads version ${v.loads.version + 1}`));
		await rm(join(dir, 'manifest.json'));
		await assert.rejects(Dataset.open(dir, { conditions, versions: v, tables: ['loads'] }), /no committed dataset/);
		const writer = new DatasetWriter(dir, { site: 'test', originalId: ORIGINAL, conditions, versions: v, routes: ['/', '/docs'], runner: 'test', shard: 'late' });
		await writer.close();
		await assert.rejects(commitDataset(dir), /shard late produced for another dataset/);
		const two = await mkdtemp(join(tmpdir(), 'mm-original-'));
		const partial = new DatasetWriter(two, { site: 'test', originalId: ORIGINAL, conditions, versions: v, routes: ['/', '/docs'], runner: 'test' });
		await writeObserved(partial, '/', observation('/'));
		await partial.close();
		await assert.rejects(commitDataset(two), /1 route\(s\) were not produced, for example \/docs/);
		const partly = await commitDataset(two, { partial: true });
		assert.deepEqual(partly.routes, ['/'], 'a partial commit names the routes produced alone');
		const held = await Dataset.open(two, { conditions, versions: v, tables: ['loads'] });
		assert.equal(held.has('/'), true);
		assert.equal(held.has('/docs'), false, 'a route not produced is not in the dataset, so a check observes it live');
		await rm(two, { recursive: true, force: true });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("a shard downloads its routes' buckets and the site-wide tables, nothing else", async () => {
	const routes = ['/', '/docs', '/a', '/b', '/c', '/d'];
	const dir = await produced(routes);
	try {
		const dataset = await Dataset.open(dir, { conditions, versions: await versions(), tables: [] });
		const files = filesFor(dataset.manifest, ['/docs']);
		const bucket = String(bucketOf('/docs')).padStart(2, '0');
		assert.ok(files.includes(`loads-${bucket}.ndjson`) && files.includes(`blobs-${bucket}`) && files.includes('manifest.json'));
		assert.ok(files.filter((f) => /^loads-/.test(f)).every((f) => f === `loads-${bucket}.ndjson`));
		const written = await readdir(dir);
		for (const f of files) if (f !== 'blobs-site') assert.ok(written.includes(f), `${f} was written`);
		assert.equal(dataset.manifest.conditionsId, conditionsId(conditions));
		assert.equal(dataset.manifest.tables.loads!.rows, routes.length * (SAMPLES.loads + 1));
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('the canary diff leaves out real-clock fields and names the facts that differ', () => {
	const a = { added: ['x'], reaction: { answeredMs: 10, regions: [[0, 0, 1, 1]], changes: ['value'] }, screenshot: Buffer.from('one') };
	assert.deepEqual(differences(a, { ...a, reaction: { ...a.reaction, answeredMs: 99, regions: [] } }), []);
	assert.deepEqual(differences({ tweened: ['path in group "Series" d|24|400'] }, { tweened: ['path in group "Series" d|19|380'] }), [], "a tween's frame count and span are the clock's");
	assert.deepEqual(
		differences(a, { ...a, added: ['y'], screenshot: Buffer.from('two') }).map((d) => d.path),
		['.added[0]', '.screenshot'],
	);
	const t = diffTable(new Map<string, unknown>([['k', a], ['only-a', 1]]), new Map<string, unknown>([['k', { ...a, added: ['z'] }]]));
	assert.deepEqual([t.onlyA, t.onlyB, t.differing.map((d) => d.key)], [['only-a'], [], ['k']]);
	assert.ok(same(diffTable(new Map([['k', a]]), new Map([['k', a]]))));
});

test('the canary names a field family that differs between two runs of the same code, and counts only a change that sticks', () => {
	const row = (focus: string, added: string[], ms: number) => ({ focus, added, reaction: { answeredMs: ms, changes: ['value'] } });
	const runs = {
		base: [new Map([['k', row('button A', ['x'], 10)]]), new Map([['k', row('button A', ['y'], 30)]])],
		head: [new Map([['k', row('button B', ['z'], 12)]]), new Map([['k', row('button B', ['x'], 11)]])],
	};
	const result = canary(['replays'], (side, run) => runs[side][run]!);
	assert.deepEqual(result.nondeterministic.map((n) => `${n.side} ${n.family}`), ['base .added[]', 'head .added[]'], 'what varies between runs of one side is named, never masked');
	assert.equal(result.tables.replays!.same, false);
	assert.match(result.tables.replays!.summary, /k \.focus/, 'the focus changed alike in both head runs: a change that sticks');
	assert.doesNotMatch(result.tables.replays!.summary, /added/);
	const alike = canary(['replays'], (side, run) => runs.base[0]!);
	assert.deepEqual([alike.nondeterministic, alike.tables.replays!.same], [[], true]);
	assert.equal(families({ a: [1, 2] }).get('.a[]'), families({ a: [1, 2] }).get('.a[]'));
	assert.notEqual(families({ a: [1, 2] }).get('.a[]'), families({ a: [2, 1] }).get('.a[]'), 'order is a fact, not sorted away');
});

test('a later dataset of the routes the first lacked is read with it as one, each route from the first that holds it', async () => {
	const base = await produced(['/', '/docs']);
	const later = await produced(['/docs', '/blog']);
	const out = await mkdtemp(join(tmpdir(), 'mm-merged-'));
	try {
		const held = await mergeDatasets([base, later], out, ['/', '/docs', '/blog', '/gone'], await versions());
		assert.deepEqual(held, ['/', '/docs', '/blog']);
		const merged = await Dataset.open(out, { conditions, versions: await versions(), tables: CHECK_READS });
		assert.deepEqual(merged.manifest.routes, ['/', '/docs', '/blog']);
		for (const route of held) {
			assert.equal(originalRoute(merged, route).kind, 'page');
			assert.equal(originalJourneys(merged, route).explored.journeys.length, 2);
			assert.equal(originalLoads(merged, route, conditions.viewports).olds.length, SAMPLES.loads);
		}
		// One copy of each route's rows: the first dataset's, never both.
		assert.equal(merged.rows('journeys', '/docs').length, (await Dataset.open(base, { conditions, versions: await versions(), tables: CHECK_READS })).rows('journeys', '/docs').length);
		assert.equal(merged.has('/gone'), false);
	} finally {
		await Promise.all([base, later, out].map((d) => rm(d, { recursive: true, force: true })));
	}
});

const menu: ParityControl = { key: 'button "Options"', role: 'button', name: 'Options', layout: false, leaves: false, disabled: false, popup: true, template: 'button', type: '', hint: '', box: { x: 16, y: 80, w: 80, h: 30 }, frameId: 0, pageY: 80 };
const frame = () => {
	const png = new PNG({ width: 2, height: 2 });
	png.data.fill(200);
	return png;
};
const filmedKey = useKey({ phase: 'use', control: menu, film: true }, 0, 0, false);
const parityHalf = (route: string): ParityOriginal => ({
	settings: paritySettings(conditions.viewports[0]!, {}),
	skipTimers: [],
	engines: ['Chromium'],
	reads: [1280, 1440, 390].map((width) => ({ width, a: { list: [menu], grid: [{ region: 'main', fx: 0.5, fy: 0.5, key: menu.key }] }, b: { list: [{ ...menu, pageY: 81 }], grid: [] } })),
	uses: { [filmedKey]: { hits: [menu.key], affected: [route], popupRole: 'menu', motion: { distinct: 2, durationMs: 100, maxGapMs: 50, medianGapMs: 50, frames: [frame(), frame()] }, close: { still: false, motion: { distinct: 1, durationMs: 0, maxGapMs: 0, medianGapMs: 0, frames: [frame()] } } } },
});

test("control parity's old half reads back where the dataset holds it, and a dataset without the table leaves the stage live", async () => {
	const routes = ['/', '/docs'];
	const dir = await produced(routes, (route) => ({ parity: route === '/docs' ? { failed: 'the original could not be loaded' } : parityHalf(route) }));
	const before = await produced(['/', '/blog'], (route) => ({ parity: parityHalf(route) }));
	const merged = await mkdtemp(join(tmpdir(), 'mm-merged-'));
	try {
		const v = await versions();
		const dataset = await Dataset.open(dir, { conditions, versions: v, tables: CHECK_READS });
		const settings = paritySettings(conditions.viewports[0]!, {});
		assert.equal(dataset.holds('control_parity', '/'), true);
		const half = originalParity(dataset, '/', settings, []);
		assert.ok(half, 'a route the producer observed control parity on is read from the dataset');
		assert.deepEqual(await half.read(1440, 0, () => assert.fail('a read the dataset holds is not observed')), parityHalf('/').reads[1]!.a);
		assert.deepEqual(await half.read(1440, 1, () => assert.fail('a read the dataset holds is not observed')), parityHalf('/').reads[1]!.b);
		const use = await half.use(filmedKey, 'Chromium', () => assert.fail('a use the dataset holds is not observed'));
		// Pictures again, as a live filming's are (each read from its PNG file).
		assert.ok([use.motion!.frames[0], use.close!.motion!.frames[0]].every((f) => f && f.width === 2 && f.height === 2 && Buffer.isBuffer(f.data)), "a filmed use's frames are pictures again");
		assert.deepEqual([...use.motion!.frames[1]!.data], [...frame().data]);
		assert.deepEqual({ ...use, motion: undefined, close: { still: use.close!.still } }, { ...parityHalf('/').uses[filmedKey], motion: undefined, close: { still: false } });
		// The producer runs no WebKit: a check comparing pop-up places there observes the old side's uses live.
		assert.deepEqual(await half.use(useKey({ phase: 'anchor', engine: 'WebKit', width: 1280, control: menu }, 0, 0, false), 'WebKit', async () => ({ missing: 'observed live' })), { missing: 'observed live' });
		await assert.rejects(half.use(useKey({ phase: 'key', control: menu, keys: ['Enter'] }, 0, 0, false), 'Chromium', async () => ({})), DatasetError, 'a Chromium use the dataset should hold and lacks is an error, never observed live in its place');
		await assert.rejects(half.read(800, 0, async () => ({ list: [], grid: [] })), DatasetError);
		assert.equal(originalParity(dataset, '/', { ...settings, maxUses: 3 }, []), undefined, 'recorded under other settings: observed live');
		assert.equal(originalParity(dataset, '/', settings, ['setInterval 500']), undefined, 'recorded on pages holding other loops: observed live');
		assert.equal(originalParity(dataset, '/docs', settings, []), undefined, 'a route the producer could not observe control parity on: observed live, as without a dataset');
		assert.equal(originalParity(dataset, '/nowhere', settings, []), undefined, 'a route the dataset does not hold: observed live');

		// A dataset produced before control_parity was a table: its routes hold none, and the stage is observed live with no error.
		await without(before, 'control_parity');
		const old = await Dataset.open(before, { conditions, versions: v, tables: CHECK_READS });
		assert.equal(old.holds('control_parity', '/'), false);
		assert.equal(originalParity(old, '/', settings, []), undefined, 'a dataset without the table leaves control parity observed live, with no error');
		assert.ok(filesFor(old.manifest, ['/']).every((f) => !f.startsWith('control_parity')), 'a shard downloads no file of a table the dataset lacks');
		// Read with one holding the table, each route's table comes from where it is held: /blog's dataset lacks it, / and /docs's holds it.
		await mergeDatasets([dir, before], merged, ['/', '/docs', '/blog'], v);
		const both = await Dataset.open(merged, { conditions, versions: v, tables: CHECK_READS });
		assert.equal(both.holds('control_parity', '/'), true);
		assert.equal(both.holds('control_parity', '/blog'), false);
		assert.ok(originalParity(both, '/', settings, []), "a route of the dataset holding the table reads its half");
		assert.equal(originalParity(both, '/blog', settings, []), undefined);
		assert.equal(originalRoute(both, '/blog').kind, 'page');
		// A table of another producer version than this checker reads is not held either: its stage is observed live.
		const other = await Dataset.open(dir, { conditions, versions: { ...v, control_parity: { ...v.control_parity, version: v.control_parity.version + 1 } }, tables: CHECK_READS });
		assert.equal(originalParity(other, '/', settings, []), undefined);
		assert.ok(dataset.rows('control_parity', '/').every((r) => r.key === parityKey('/', 'desktop')));
	} finally {
		await Promise.all([dir, before, merged].map((d) => rm(d, { recursive: true, force: true })));
	}
});

test("a route's probes read back as the old half asked of them; a dataset produced without the table has none and is read whole", async () => {
	const control = { role: 'button', name: 'Options', nth: 0, kind: 'button', classes: ['popup'], region: 'main', popup: 'menu' };
	const sequence = sequencesFor('popup', control)[0]!;
	const asked = probesAsked(['Save'], [['button|Options|0', [{ action: 'click', target: { role: 'button', name: 'Open', nth: 0 } }]]], { origin: 'http://old' } as SideEnv);
	const runs: OldSequence = { old: [{ control: 'button "Options"' }, { open: ['menu'] }], oldStates: [], again: [{ control: 'button "Options"' }, { open: ['menu'] }], againStates: [] };
	const scan = { found: [control], prints: { [controlKey(control)]: 'print' } };
	const probes: ProbesOriginal = { viewport: 'desktop', asked, scan, sequences: [{ control, sequence, runs }] };
	const dir = await produced(['/', '/docs'], (route) => ({ probes: route === '/' ? probes : { viewport: 'desktop', asked, failed: 'the old page did not load' } }));
	const bare = await mkdtemp(join(tmpdir(), 'mm-bare-'));
	const out = await mkdtemp(join(tmpdir(), 'mm-merged-'));
	try {
		const v = await versions();
		const dataset = await openOriginal(dir);
		assert.ok(dataset.holds('probes', '/'));
		const stored = originalProbes(dataset, '/', 'desktop', asked)!;
		assert.deepEqual(stored.scan, scan);
		assert.deepEqual(stored.sequence(control, sequence), runs);
		assert.throws(() => stored.sequence(control, sequencesFor('popup', control)[1]!), MissingRow, 'a sequence the dataset lacks is an error, never a miss');
		assert.equal(originalProbes(dataset, '/', 'desktop', { ...asked, notify: [] }), undefined, 'probes asked otherwise are observed live');
		assert.equal(originalProbes(dataset, '/docs', 'desktop', asked), undefined, 'a route the old site could not be probed on is probed live');
		assert.ok(!(CHECK_READS as readonly string[]).includes('probes'), 'a dataset without probes is read, its probes observed live');
		const later = await Dataset.open(dir, { versions: { ...v, probes: { ...v.probes, version: v.probes.version + 1 } }, tables: CHECK_READS });
		assert.equal(originalProbes(later, '/', 'desktop', asked), undefined, 'probes of another producer version are observed live');
		// The dataset as one produced before the table: read whole, its probes observed live, merged with and downloaded like any.
		await cp(dir, bare, { recursive: true });
		await without(bare, 'probes');
		const older = await openOriginal(bare);
		assert.equal(older.holds('probes', '/'), false);
		assert.equal(originalProbes(older, '/', 'desktop', asked), undefined);
		assert.equal(originalRoute(older, '/').kind, 'page');
		assert.ok(filesFor(older.manifest, ['/']).length > 1);
		assert.deepEqual(await mergeDatasets([bare, dir], out, ['/', '/docs'], v), ['/', '/docs']);
		const merged = await openOriginal(out);
		assert.equal(merged.holds('probes', '/'), true, "merged with one produced without it, each route's probes are read from where they are held");
		assert.deepEqual(originalProbes(merged, '/', 'desktop', asked)!.scan, scan);
	} finally {
		await Promise.all([dir, bare, out].map((d) => rm(d, { recursive: true, force: true })));
	}
});

test('past 64 shards each shard is a slice of one bucket, and the slices, put together, read back as one shard of the bucket would', async () => {
	const routes = Array.from({ length: 400 }, (_, i) => `/r/${i}`);
	const count = BUCKETS * 3;
	const owned = Array.from({ length: count }, (_, index) => shardRoutes(routes, { index, count }));
	assert.deepEqual(owned.flat().sort(), [...routes].sort(), 'every route is in exactly one slice');
	for (const [index, mine] of owned.entries()) assert.ok(mine.every((r) => bucketOf(r) === index % BUCKETS), 'a slice holds routes of its bucket alone');
	assert.ok(owned.slice(0, BUCKETS).every((mine, b) => mine.length >= owned[b + BUCKETS]!.length && owned[b + BUCKETS]!.length >= owned[b + 2 * BUCKETS]!.length), "a bucket's routes are dealt in turn");
	assert.equal(shardProblem({ index: 0, count: BUCKETS + 1 }), `past ${BUCKETS} shards the count is a multiple of ${BUCKETS}, each shard a slice of one bucket`);
	assert.equal(shardProblem({ index: count, count }), 'a shard is 0 to count-1');
	assert.equal(shardProblem({ index: count - 1, count }), undefined);

	// One bucket, produced whole in one folder and in three slices in three folders.
	const bucket = bucketOf(routes[0]!);
	const site = routes.filter((r) => bucketOf(r) === bucket);
	assert.ok(site.length >= 3, 'the bucket has a route for every slice');
	const v = await versions();
	const root = await mkdtemp(join(tmpdir(), 'mm-original-'));
	try {
		const whole = join(root, 'whole');
		const writer = new DatasetWriter(whole, { site: 'test', originalId: ORIGINAL, conditions, versions: v, routes: site, runner: 'test', shard: 'whole' });
		for (const route of shardRoutes(site, { index: bucket, count: BUCKETS })) await writeObserved(writer, route, observation(route));
		await writer.close();
		await commitDataset(whole);
		const slices: string[] = [];
		for (let slice = 0; slice < 3; slice++) {
			const index = bucket + slice * BUCKETS;
			const out = join(root, `slice-${slice}`);
			const part = new DatasetWriter(out, { site: 'test', originalId: ORIGINAL, conditions, versions: v, routes: site, runner: 'test', shard: `${index}-of-${count}` });
			for (const route of shardRoutes(site, { index, count })) await writeObserved(part, route, observation(route));
			await part.close();
			slices.push(out);
		}
		const merged = join(root, 'merged');
		await mergeParts(merged, slices);
		await commitDataset(merged);
		const tables = ['loads', 'journeys', 'replays', 'forced_states'] as const;
		const [a, b] = [await Dataset.open(whole, { originalId: ORIGINAL, conditions, versions: v, tables }), await Dataset.open(merged, { originalId: ORIGINAL, conditions, versions: v, tables })];
		for (const route of site) {
			assert.deepEqual(originalLoads(b, route, conditions.viewports), originalLoads(a, route, conditions.viewports));
			assert.deepEqual(originalJourneys(b, route), originalJourneys(a, route));
			assert.deepEqual(originalStates(b, route, 'desktop', []), originalStates(a, route, 'desktop', []));
		}
		assert.deepEqual((await readdir(merged)).filter((f) => f.startsWith('blobs-')), (await readdir(whole)).filter((f) => f.startsWith('blobs-')));
		await assert.rejects(mergeParts(join(root, 'again'), [slices[0]!, slices[0]!]), /is in two of the folders put together/);
		// The same slice produced twice under two names: its routes would be read twice.
		const dup = join(root, 'dup');
		const part = new DatasetWriter(dup, { site: 'test', originalId: ORIGINAL, conditions, versions: v, routes: site, runner: 'test', shard: 'dup' });
		await writeObserved(part, site[0]!, observation(site[0]!));
		await part.close();
		const twice = join(root, 'twice');
		await mergeParts(twice, [...slices, dup]);
		await assert.rejects(commitDataset(twice), new RegExp(`1 route\\(s\\) were produced by two shards, for example ${site[0]!.replaceAll('/', '\\/')}`));
		// Moved, not copied: the same dataset, and the parts' files are no longer held twice.
		const copies = join(root, 'copies');
		await cp(join(root, 'slice-0'), join(copies, 'slice-0'), { recursive: true });
		await cp(join(root, 'slice-1'), join(copies, 'slice-1'), { recursive: true });
		await cp(join(root, 'slice-2'), join(copies, 'slice-2'), { recursive: true });
		const moved = join(root, 'moved');
		await mergeParts(moved, [0, 1, 2].map((i) => join(copies, `slice-${i}`)), { move: true });
		await commitDataset(moved);
		const c = await Dataset.open(moved, { originalId: ORIGINAL, conditions, versions: v, tables });
		for (const route of site) assert.deepEqual(originalJourneys(c, route), originalJourneys(a, route));
		const left = (await readdir(copies, { recursive: true, withFileTypes: true })).filter((e) => e.isFile());
		assert.deepEqual(left.map((e) => e.name), [], 'a moved part leaves no file behind');
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

/** Takes `table` out of a committed dataset's manifest, as a dataset produced before the table was has it. */
async function without(dir: string, table: string): Promise<void> {
	const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as { tables: Record<string, unknown> };
	delete manifest.tables[table];
	await writeFile(join(dir, 'manifest.json'), JSON.stringify(manifest));
}

test('a dataset produced without the shortcuts table is read, its shortcuts observed live, and merged with one holding them without them', async () => {
	const base = await produced(['/', '/docs']);
	const later = await produced(['/blog']);
	const out = await mkdtemp(join(tmpdir(), 'mm-merged-'));
	try {
		await without(base, 'shortcuts');
		const v = await versions();
		const older = await Dataset.open(base, { conditions, versions: v, tables: CHECK_READS });
		assert.equal(older.holds('shortcuts'), false);
		assert.equal(originalShortcuts(older, '/', 'desktop'), undefined, 'no old half to read: the stage is observed live');
		assert.ok(filesFor(older.manifest, ['/docs']).every((f) => !f.startsWith('shortcuts')), 'a shard downloads no file of a table the dataset lacks');
		const current = await Dataset.open(later, { conditions, versions: v, tables: CHECK_READS });
		assert.equal(current.holds('shortcuts'), true);
		const stale = await Dataset.open(later, { conditions, versions: { ...v, shortcuts: { ...v.shortcuts, version: v.shortcuts.version + 1 } }, tables: CHECK_READS });
		assert.equal(originalShortcuts(stale, '/blog', 'desktop'), undefined, "a table of another producer version than the checker's is observed live, never misread");
		assert.deepEqual(await mergeDatasets([base, later], out, ['/', '/docs', '/blog'], v), ['/', '/docs', '/blog']);
		const merged = await Dataset.open(out, { conditions, versions: v, tables: CHECK_READS });
		assert.equal(merged.holds('shortcuts', '/'), false, 'the routes of a dataset produced without the table hold none');
		assert.equal(merged.holds('shortcuts', '/blog'), true, "a route of the dataset holding it reads it: each route's table from where it is held");
		assert.deepEqual(originalShortcuts(merged, '/blog', 'desktop'), observation('/blog').shortcuts);
		assert.equal(originalShortcuts(merged, '/', 'desktop'), undefined);
		assert.equal(originalJourneys(merged, '/blog').explored.journeys.length, 2, 'every other table is merged as before');
	} finally {
		await Promise.all([base, later, out].map((d) => rm(d, { recursive: true, force: true })));
	}
});

test('the canary is four productions, each dealt over jobs by its routes, and its diff puts each together from the folders its jobs kept', async () => {
	const script = new URL('../scripts/datasets-canary.ts', import.meta.url).pathname;
	const node = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
	// A whole production of the canary's routes took 55 to 57 minutes on a runner, against a job's 60: the job matrix datasets.yml
	// reads from here deals each of the four productions (two runs a side) over shards of its routes, one shard a job.
	const jobs = JSON.parse(node('runs').stdout) as typeof CANARY_JOBS;
	assert.deepEqual(jobs, CANARY_JOBS);
	for (const side of ['base', 'head'] as const) assert.deepEqual([...new Set(jobs.filter((r) => r.side === side).map((r) => r.run))], [1, 2], `two runs of ${side}`);
	for (const r of CANARY_RUNS) assert.deepEqual(jobs.filter((j) => j.side === r.side && j.run === r.run).map((j) => j.shard), [...Array(CANARY_SHARDS).keys()], `every shard of ${canaryDir(r)}`);
	assert.ok(CANARY_SHARDS > 1);
	assert.equal(new Set(jobs.map(canaryJobDir)).size, jobs.length, 'each job has a folder of its own');
	const root = await mkdtemp(join(tmpdir(), 'mm-canary-'));
	const routes = ['/', '/docs', '/blog', '/blocks'];
	// What each job's `produce --shard k/n` leaves: its part of the production, every n-th route from the k-th, not committed.
	const shardOf = async (k: number, route: (r: string) => string = (r) => r, at?: ProducerVersions) => {
		const dir = await mkdtemp(join(tmpdir(), 'mm-canary-shard-'));
		const all = routes.map(route);
		const writer = new DatasetWriter(dir, { site: 'canary', originalId: ORIGINAL, conditions, versions: at ?? (await versions()), routes: all, runner: 'canary', shard: `${k}-of-${CANARY_SHARDS}` });
		// The site's layout survey, which every shard makes and the first writes.
		if (k === 0) for (const r of all) await writer.add('layout_survey', keys.route(r), undefined, { route: r, layout: ['header|link|Docs|0'], own: 1 });
		for (const r of all.filter((_, i) => i % CANARY_SHARDS === k)) await writeObserved(writer, r, observation(r));
		await writer.close();
		return dir;
	};
	try {
		for (const j of jobs) await cp(await shardOf(j.shard), join(root, canaryJobDir(j)), { recursive: true });
		const alike = node('diff', '--root', root);
		assert.equal(alike.status, 0, alike.stderr);
		const result = JSON.parse(alike.stdout) as ReturnType<typeof canary>;
		assert.ok(Object.values(result.tables).every((t) => t.same));
		assert.equal(result.tables.layout_survey?.summary, 'alike', 'the layout survey is compared too');
		// A dispatched canary of two commits a version raise lies between: each production is read at the versions it was made
		// at, so the same rows are alike, not read as gone on the side whose lock names another version.
		const v = await versions();
		const raised = { ...v, served: { ...v.served, version: v.served.version + 1 } };
		for (const j of jobs.filter((x) => x.side === 'head')) {
			await rm(join(root, canaryJobDir(j)), { recursive: true });
			await cp(await shardOf(j.shard, undefined, raised), join(root, canaryJobDir(j)), { recursive: true });
		}
		const across = node('diff', '--root', root);
		assert.equal(across.status, 0, across.stderr);
		assert.equal((JSON.parse(across.stdout) as ReturnType<typeof canary>).tables.served?.summary, 'alike');
		// Seeded: a shard of the last production missing; a diff that did not put every shard together would pass.
		const last = join(root, canaryJobDir(jobs.at(-1)!));
		await rm(last, { recursive: true });
		const missing = node('diff', '--root', root);
		assert.notEqual(missing.status, 0);
		// Seeded: the last job's shard holds other routes; a diff that did not read that job's folder would pass.
		await cp(await shardOf(jobs.at(-1)!.shard, (r) => `${r}x`), last, { recursive: true });
		const other = node('diff', '--root', root);
		assert.notEqual(other.status, 0);
		assert.match(other.stderr, /another dataset/);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

/** The route's observation with other journeys than `observation`'s: what a producer of a later journeys version explores. */
function explored2(route: string): RouteObservation {
	const seen = observation(route);
	const plain = [{ name: 'click B', steps: [{ action: 'click', target: { role: 'button', name: 'B' } }], expected: [step('b', 11)] }];
	const run = (k: number) => [[step(`v2 r${k}`, 30 + k)]];
	return { ...seen, journeys: { explored: { journeys: plain, elements: [{ element: 'button "B"', signature: 'main|button|B|0', layout: false, by: 'click B' }], skipped: 0, deferred: [] }, replays: { plain: [plain.map((j) => j.expected), run(1), run(2)], risky: [], dark: [], arrival: [] }, arrival: [] } } as unknown as RouteObservation;
}

/** What `run-produce.ts` does per route against a recording, with observations given: only the tables the recording lacks are written. */
async function producedAgainst(from: Dataset, routes: readonly string[], v: ProducerVersions, observe: (route: string) => RouteObservation): Promise<{ dir: string; produced: Map<string, Set<Table>> }> {
	const dir = await mkdtemp(join(tmpdir(), 'mm-tables-'));
	const writer = new DatasetWriter(dir, { site: 'test', originalId: ORIGINAL, conditions, versions: v, routes, runner: 'test' });
	const produced = new Map<string, Set<Table>>();
	for (const route of routes) {
		const tables = staleTables(from, route, ownersDigest([]));
		if (!tables.size) continue;
		produced.set(route, tables);
		const upstream = upstreamOf(from, route, tables, conditions);
		await writeObserved(writer, route, { ...observe(route), tables }, { tables, upstream, owners: ownersDigest([]) });
	}
	await writer.close();
	await commitDataset(dir, { partial: true });
	return { dir, produced };
}

const file = (dir: string, name: string) => readFile(join(dir, name), 'utf8').catch(() => '');

test('a table whose version moved is produced again alone, with what reads it, and read beside the rows the recording kept', async () => {
	const routes = ['/', '/docs', '/blocks'];
	const v = await versions();
	const recording = await produced(routes);
	const out = await mkdtemp(join(tmpdir(), 'mm-merged-'));
	// A seeded bump of one table: the journeys' producer version moves.
	const bumped: ProducerVersions = { ...v, journeys: { ...v.journeys, version: v.journeys.version + 1 } };
	let later: string | undefined;
	try {
		const kept = await Dataset.open(recording, { conditions, versions: bumped, tables: [] });
		for (const route of routes) {
			assert.equal(kept.has(route), true, 'the route is still read');
			for (const t of ['served', 'responses', 'loads', 'forced_states', 'shortcuts', 'routes'] as const) assert.equal(kept.holds(t, route), true, `${t} did not move, so it is read`);
			for (const t of ['controls', 'journeys', 'replays'] as const) assert.equal(kept.holds(t, route), false, `${t} is produced with the journeys, so it is observed live`);
			assert.throws(() => originalJourneys(kept, route), DatasetError, 'a table of another version is never read');
			assert.deepEqual(originalLoads(kept, route, conditions.viewports).olds, observation(route).loads.samples);
			assert.deepEqual([...staleTables(kept, route, ownersDigest([]))].sort(), ['controls', 'journeys', 'probes', 'replays', 'routes', 'touch'], 'the journeys group, the routes row that marks it live, and the probes and taps chosen from it are produced again, nothing else');
			assert.deepEqual([...staleTables(kept, route, ownersDigest([['main|nav|Docs|0', '/']]))].sort(), ['controls', 'journeys', 'probes', 'replays', 'routes', 'touch'], 'journeys explored under other layout owners are produced again too');
		}
		assert.deepEqual([...producedWith(['loads'])].sort(), ['control_parity', 'controls', 'forced_states', 'journeys', 'loads', 'menus', 'probes', 'replays', 'responses', 'routes', 'shortcuts', 'touch'], 'what reads the loads moves with them');
		assert.deepEqual([...producedWith(['forced_states'])], ['forced_states'], 'nothing reads the forced states');
		assert.throws(() => upstreamOf(kept, '/', new Set(['served']), conditions).loads(), /loads is no declared input of served/, 'a producer reads only its declared inputs from the recording');

		const tables = await producedAgainst(kept, routes, bumped, explored2);
		later = tables.dir;
		const manifest = JSON.parse(await file(later, 'manifest.json')) as Manifest;
		assert.deepEqual(Object.keys(manifest.tables).sort(), ['controls', 'journeys', 'probes', 'replays', 'routes', 'touch'], 'the table production holds the tables it produced alone');
		assert.equal(manifest.tables.journeys!.producerVersion, bumped.journeys.version);
		const alone = await Dataset.open(later, { conditions, versions: bumped, tables: [] });
		assert.equal(alone.has('/'), false, 'without the loads it was produced from, the table production is read for nothing');

		assert.deepEqual(await mergeDatasets([later, recording], out, routes, bumped), routes);
		const merged = await Dataset.open(out, { conditions, versions: bumped, tables: CHECK_READS });
		for (const route of routes) {
			for (const t of ['routes', 'served', 'responses', 'loads', 'controls', 'journeys', 'replays', 'forced_states', 'shortcuts'] as const) assert.equal(merged.holds(t, route), true, `${t} of ${route} is read`);
			assert.deepEqual(originalJourneys(merged, route).explored.journeys.map((j) => j.name), ['click B'], 'the journeys are the new version');
			assert.deepEqual(originalLoads(merged, route, conditions.viewports), originalLoads(kept, route, conditions.viewports), 'the loads are the recording kept');
			assert.deepEqual(originalStates(merged, route, 'desktop', []), originalStates(kept, route, 'desktop', []));
		}
		// The kept tables' rows are the recording's own lines, untouched.
		for (const route of routes) for (const t of ['loads', 'responses', 'forced_states', 'shortcuts', 'served'] as const) assert.equal(merged.rowsDigest(t, route), kept.rowsDigest(t, route), `${t} of ${route}`);
		const again = await Dataset.open(out, { conditions, versions: bumped, tables: [] });
		for (const route of routes) assert.equal(staleTables(again, route, ownersDigest([])).size, 0, 'brought up to date, nothing is left to produce');
	} finally {
		await Promise.all([recording, out, ...(later ? [later] : [])].map((d) => rm(d, { recursive: true, force: true })));
	}
});

test('a table produced from other input rows than the ones at hand is not read, and a dataset from before table productions is read whole or not at all', async () => {
	const routes = ['/', '/docs'];
	const v = await versions();
	const bumped: ProducerVersions = { ...v, journeys: { ...v.journeys, version: v.journeys.version + 1 } };
	const recording = await produced(routes);
	const other = await produced(routes);
	const out = await mkdtemp(join(tmpdir(), 'mm-merged-'));
	let later: string | undefined;
	try {
		later = (await producedAgainst(await Dataset.open(recording, { conditions, versions: bumped, tables: [] }), routes, bumped, explored2)).dir;
		// The other production's loads differ from those the journeys were produced from.
		const loadsOf = async (dir: string) => (await readdir(dir)).filter((f) => f.startsWith('loads-'));
		for (const f of await loadsOf(other)) await writeFile(join(other, f), (await file(other, f)).replaceAll('text 1', 'text one'));
		const m = JSON.parse(await file(other, 'manifest.json')) as Manifest & { produced?: unknown };
		// As one was committed then: every table named, the site-wide survey too.
		delete m.produced;
		(m.tables as Record<string, unknown>).layout_survey = { producerVersion: v.layout_survey.version, closure: v.layout_survey.closure, rows: 0, buckets: [] };
		await writeFile(join(other, 'manifest.json'), JSON.stringify(m));
		await mergeDatasets([later, other], out, routes, bumped);
		const merged = await Dataset.open(out, { conditions, versions: bumped, tables: [] });
		for (const route of routes) {
			assert.equal(merged.holds('loads', route), true);
			assert.equal(merged.holds('journeys', route), false, 'journeys produced from other loads than the ones read are observed live');
			assert.equal(merged.holds('routes', route), true, "the other dataset's routes row, beside its own loads");
		}
		// A dataset from before table productions: every table read beside its own rows alone.
		const legacy = await Dataset.open(other, { conditions, versions: v, tables: [] });
		for (const route of routes) for (const t of ['loads', 'journeys', 'forced_states', 'routes'] as const) assert.equal(legacy.holds(t, route), true);
		const surveyed = await Dataset.open(other, { conditions, versions: { ...v, layout_survey: { ...v.layout_survey, version: v.layout_survey.version + 1 } }, tables: [] });
		assert.equal(surveyed.holds('journeys', '/'), false, 'with the layout survey moved, its journeys were explored under owners nobody recorded');
		assert.equal(surveyed.holds('loads', '/'), true);
	} finally {
		await Promise.all([recording, other, out, ...(later ? [later] : [])].map((d) => rm(d, { recursive: true, force: true })));
	}
});

test('a producer finishes a route with whole groups, naming every table it wrote rows of', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'mm-original-'));
	try {
		const writer = new DatasetWriter(dir, { site: 'test', originalId: ORIGINAL, conditions, versions: await versions(), routes: ['/'], runner: 'test' });
		await writer.add('loads', 'k', '/', { a: 1 });
		assert.throws(() => writer.finish('/', ['routes']), /rows of loads were added but the route is not finished with them/);
		assert.throws(() => writer.finish('/', ['loads']), /responses, loads are produced together/);
		writer.finish('/', ['loads', 'responses']);
		assert.throws(() => void writer.add('loads', 'k2', '/', { a: 2 }), /added after the route was finished/);
		await writer.close();
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('the canary proves a moved table alike from its own families: noise in another table is not its noise, noise in its own is', () => {
	const runs = (noisy: boolean) => (side: 'base' | 'head', run: 0 | 1, table: string) => new Map<string, unknown>([['k', table === 'touch' && noisy ? { read: run } : { read: 1 }]]);
	const result = canary(['forced_states', 'touch'], runs(true));
	assert.deepEqual(result.nondeterministic.map((n) => `${n.table} ${n.side}`), ['touch base', 'touch head']);
	assert.deepEqual(canaryVerdict(['forced_states'], result), { noise: [], differ: [] }, 'forced_states is alike, whatever touch does');
	assert.deepEqual(canaryVerdict(['touch'], result).noise.map((n) => n.table), ['touch', 'touch'], 'a noisy moved table is never proved');
	const changed = canary(['forced_states'], (side) => new Map<string, unknown>([['k', { read: side === 'head' ? 2 : 1 }]]));
	assert.deepEqual(canaryVerdict(['forced_states'], changed).differ, ['forced_states']);
});
