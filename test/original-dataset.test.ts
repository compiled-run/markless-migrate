import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { canary, differences, diffTable, families, same } from '../src/data/original/canary.ts';
import { bucketOf, conditionsId, keys, OPTIONAL_TABLES, SAMPLES, type Conditions } from '../src/data/original/dataset.ts';
import { readLock } from '../src/data/original/lock.ts';
import { writeObserved, writeProbes, writeRoute, type ProbesOriginal, type RouteObservation } from '../src/data/original/produce.ts';
import type { SideEnv } from '../src/check/browser.ts';
import { controlKey } from '../src/check/probes-compare.ts';
import { probesAsked, sequencesFor, type OldSequence } from '../src/check/probes.ts';
import { digest } from '../src/data/codec.ts';
import { CHECK_READS, openOriginal, originalAnswers, originalJourneys, originalLoads, originalProbes, originalRoute, originalStates } from '../src/data/original/read.ts';
import { mergeDatasets } from '../src/data/original/merge.ts';
import { commitDataset, Dataset, DatasetError, DatasetWriter, filesFor, MissingRow, type ProducerVersions } from '../src/data/original/store.ts';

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
		loads: { samples: [capture(1), capture(2), capture(3)], loads: [`http://old${route}`], answers: [{ url: 'https://api.github.com/repos/x', status: 200, headers: { 'content-type': 'application/json' }, body: Buffer.from('{"stars":1}') }] },
		journeys: {
			explored: { journeys: plain, elements: [{ element: 'button "A"', signature: 'main|button|A|0', layout: false, by: 'click A' }], skipped: 0, deferred: [{ journey: { name: 'delete', steps: [] }, signature: 'main|button|Delete|0' }], arrival: { entry: '/docs', link: { role: 'link', name: route } } },
			replays: { plain: [plain.map((j) => j.expected), run(1), run(2)], risky: [[[step('gone', 5)]], [[step('gone', 6)]]], dark: [[[step('dark', 7)]], [[step('dark', 8)]]], arrival: [[[step('arrived', 9)]], [[step('arrived', 10)]]] },
			arrival: [{ name: 'click A, after arriving', steps: [], start: '/docs' }],
		},
	} as unknown as RouteObservation;
}

async function produced(routes: readonly string[]): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'mm-original-'));
	const v = await versions();
	const half = Math.ceil(routes.length / 2);
	for (const [shard, part] of [routes.slice(0, half), routes.slice(half)].entries()) {
		const writer = new DatasetWriter(dir, { site: 'test', originalId: ORIGINAL, conditions, versions: v, routes, runner: 'test', shard: String(shard) });
		for (const route of part) await writeObserved(writer, route, observation(route));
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
			assert.deepEqual(journeys.explored, seen.journeys.explored);
			assert.equal(journeys.explored.journeys[0]!.expected, journeys.runs[0]![0], "the recorded run is the exploration's own, as live");
			assert.deepEqual(journeys.runs, seen.journeys.replays.plain);
			assert.equal(journeys.runs.length, SAMPLES.plain);
			assert.deepEqual([journeys.oldRisky, journeys.oldRiskyAgain], seen.journeys.replays.risky);
			assert.deepEqual(journeys.dark, seen.journeys.replays.dark);
			assert.deepEqual(journeys.arrival, { journeys: seen.journeys.arrival, runs: seen.journeys.replays.arrival });
			const states = originalStates(dataset, route, 'desktop', []);
			assert.deepEqual(states, seen.states);
			assert.ok(states.noise[0]!.props instanceof Set, 'the noise reads back as a set of properties');
			assert.ok(Buffer.isBuffer(states.states[0] && 'shots' in states.states[0] ? states.states[0].shots![0] : undefined), "a state's shot is bytes again");
			assert.throws(() => originalStates(dataset, route, 'desktop', [{ url: '/other.css', text: 'a {}' }]), DatasetError, 'states found in other stylesheets than the stored loads hold are not read');
		}
		assert.ok(CHECK_READS.includes('forced_states'), "a check refuses a dataset whose forced states are another producer version's");
		assert.equal(originalAnswers(dataset, routes).length, 1, 'one third-party answer, however many routes read it');
		assert.throws(() => dataset.row('loads', '/nowhere', keys.load('/nowhere', ['desktop', 'mobile'], 0)), MissingRow);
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
		await writeRoute(partial, '/', observation('/'));
		await partial.close();
		await assert.rejects(commitDataset(two), /1 route\(s\) were not produced, for example \/docs/);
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
		assert.equal(dataset.manifest.tables.loads.rows, routes.length * (SAMPLES.loads + 1));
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
		const held = await mergeDatasets([base, later], out, ['/', '/docs', '/blog', '/gone']);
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

test("a route's probes read back as the old half asked of them; a dataset produced without the table has none and is read whole", async () => {
	const dir = await produced(['/', '/docs']);
	const bare = await mkdtemp(join(tmpdir(), 'mm-bare-'));
	const out = await mkdtemp(join(tmpdir(), 'mm-merged-'));
	try {
		const v = await versions();
		const control = { role: 'button', name: 'Options', nth: 0, kind: 'button', classes: ['popup'], region: 'main', popup: 'menu' };
		const sequence = sequencesFor('popup', control)[0]!;
		const asked = probesAsked(['Save'], [['button|Options|0', [{ action: 'click', target: { role: 'button', name: 'Open', nth: 0 } }]]], { origin: 'http://old' } as SideEnv);
		const runs: OldSequence = { old: [{ control: 'button "Options"' }, { open: ['menu'] }], oldStates: [], again: [{ control: 'button "Options"' }, { open: ['menu'] }], againStates: [] };
		const scan = { found: [control], prints: { [controlKey(control)]: 'print' } };
		const probes: ProbesOriginal = { viewport: 'desktop', asked, scan, sequences: [{ control, sequence, runs }] };
		const writer = new DatasetWriter(dir, { site: 'test', originalId: ORIGINAL, conditions, versions: v, routes: ['/', '/docs'], runner: 'test', shard: 'probes' });
		await writeProbes(writer, '/', probes);
		await writeProbes(writer, '/docs', { viewport: 'desktop', asked, failed: 'the old page did not load' });
		await writer.close();
		await commitDataset(dir);
		const dataset = await openOriginal(dir);
		assert.ok(dataset.holds('probes'));
		const stored = originalProbes(dataset, '/', 'desktop', asked)!;
		assert.deepEqual(stored.scan, scan);
		assert.deepEqual(stored.sequence(control, sequence), runs);
		assert.throws(() => stored.sequence(control, sequencesFor('popup', control)[1]!), MissingRow, 'a sequence the dataset lacks is an error, never a miss');
		assert.equal(originalProbes(dataset, '/', 'desktop', { ...asked, notify: [] }), undefined, 'probes asked otherwise are observed live');
		assert.equal(originalProbes(dataset, '/docs', 'desktop', asked), undefined, 'a route the old site could not be probed on is probed live');
		assert.ok(OPTIONAL_TABLES.has('probes') && !(CHECK_READS as readonly string[]).includes('probes'), 'a dataset without probes is read, its probes observed live');
		const later = await Dataset.open(dir, { versions: { ...v, probes: { ...v.probes, version: v.probes.version + 1 } }, tables: CHECK_READS });
		assert.equal(originalProbes(later, '/', 'desktop', asked), undefined, 'probes of another producer version are observed live');
		// The dataset as one produced before the table: read whole, its probes observed live, merged with and downloaded like any.
		await cp(dir, bare, { recursive: true });
		const manifest = JSON.parse(await readFile(join(bare, 'manifest.json'), 'utf8')) as { tables: Record<string, unknown> };
		delete manifest.tables.probes;
		await writeFile(join(bare, 'manifest.json'), JSON.stringify(manifest));
		const older = await openOriginal(bare);
		assert.equal(older.holds('probes'), false);
		assert.equal(originalProbes(older, '/', 'desktop', asked), undefined);
		assert.equal(originalRoute(older, '/').kind, 'page');
		assert.ok(filesFor(older.manifest, ['/']).length > 1);
		assert.deepEqual(await mergeDatasets([bare, dir], out, ['/', '/docs']), ['/', '/docs']);
		assert.equal((await openOriginal(out)).holds('probes'), false, 'merged after one produced without it, the table is not read');
	} finally {
		await Promise.all([dir, bare, out].map((d) => rm(d, { recursive: true, force: true })));
	}
});
