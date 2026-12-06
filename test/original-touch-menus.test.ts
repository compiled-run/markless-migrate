// The touch and menus tables of the original's dataset: what the producer wrote reads back as OLD's half of each stage, and a
// dataset produced before the tables existed is still read, its touch and menus stages observed live.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { MenusOld } from '../src/check/menus.ts';
import type { Target } from '../src/check/journeys.ts';
import type { Tap } from '../src/check/touch-compare.ts';
import { keys, OPTIONAL_TABLES, type Conditions, type Manifest } from '../src/data/original/dataset.ts';
import { readLock } from '../src/data/original/lock.ts';
import { mergeDatasets } from '../src/data/original/merge.ts';
import { writeMenus, writeTouch, type TouchOriginal } from '../src/data/original/produce.ts';
import { CHECK_READS, originalMenus, originalTouch } from '../src/data/original/read.ts';
import { commitDataset, Dataset, DatasetWriter, type ProducerVersions } from '../src/data/original/store.ts';

const conditions: Conditions = { viewports: [{ name: 'desktop', width: 1280, height: 800, isMobile: false }], freeze: false, block: { add: [], allow: [] }, sendWrites: false, serverClock: false, journeys: {}, switched: [], role: null };
const ORIGINAL = 'c'.repeat(64);

const tap = (line: string): Tap => ({ url: '/', navigated: false, added: [line], removed: [] });
const details: Target[] = [{ role: 'button', name: 'Details', nth: 0 }];
const touch: TouchOriginal[] = [{ profile: 'android', controls: [{ targets: details, first: [tap('Shown')], again: [tap('Shown again')] }] }];
const menus: MenusOld[] = [{ viewport: 'desktop', found: 1, openers: [{ role: 'button', name: 'Actions', nth: 0 }], old: { atLoad: {}, opened: [{ opener: { role: 'button', name: 'Actions', nth: 0 }, copies: {}, items: [{ role: 'menuitem', name: 'Archive', nth: 0 }], presses: [{ item: { role: 'menuitem', name: 'Archive', nth: 0 }, answered: true, effect: '+ Archived' }] }] } }];

async function produced(routes: readonly string[], versions: ProducerVersions, withTables = true): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'mm-touch-menus-'));
	const writer = new DatasetWriter(dir, { site: 'test', originalId: ORIGINAL, conditions, versions, routes, runner: 'test' });
	for (const route of routes) {
		await writeTouch(writer, route, touch);
		await writeMenus(writer, route, menus);
		await writer.add('routes', keys.route(route), route, { kind: 'page', status: 200, contentType: 'text/html', chain: [] });
	}
	await writer.close();
	await commitDataset(dir);
	if (!withTables) await dropTables(dir);
	return dir;
}

/** The dataset as one produced before the touch and menus tables existed: its manifest names neither. */
async function dropTables(dir: string): Promise<void> {
	const manifest = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as Manifest;
	const tables = { ...manifest.tables } as Partial<Manifest['tables']>;
	for (const t of OPTIONAL_TABLES) delete tables[t];
	await writeFile(join(dir, 'manifest.json'), JSON.stringify({ ...manifest, tables }));
}

test("the touch and menus rows read back as OLD's half: each phone's two runs of a control, and each viewport's openers and old side", async () => {
	const versions = (await readLock()).producers;
	const dir = await produced(['/'], versions);
	try {
		const dataset = await Dataset.open(dir, { versions, tables: CHECK_READS});
		assert.ok(dataset.holds('touch') && dataset.holds('menus'));
		const taps = originalTouch(dataset, '/')!;
		assert.deepEqual(taps('android', [{ role: 'button', name: 'Details', nth: 0 }]), touch[0]!.controls[0]);
		assert.equal(taps('iphone', details), undefined, 'a phone the producer had no browser for is tapped live');
		assert.equal(taps('android', [{ role: 'button', name: 'Other', nth: 0 }]), undefined, 'a control the stored journeys did not choose is tapped live');
		assert.deepEqual(originalMenus(dataset, '/')!('desktop'), menus[0]);
		assert.equal(originalMenus(dataset, '/')!('mobile'), undefined);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('a dataset produced before the touch and menus tables is read, the two stages observed live; one of another version of them is not read', async () => {
	const versions = (await readLock()).producers;
	const old = await produced(['/', '/docs'], versions, false);
	const later = await produced(['/blog'], versions);
	const out = await mkdtemp(join(tmpdir(), 'mm-touch-menus-merged-'));
	try {
		const dataset = await Dataset.open(old, { versions, tables: CHECK_READS});
		assert.ok(!dataset.holds('touch') && !dataset.holds('menus'), 'a check observes both stages live on it');
		assert.equal(originalTouch(dataset, '/'), undefined);
		assert.equal(originalMenus(dataset, '/'), undefined);
		const otherVersion = await Dataset.open(later, { versions: { ...versions, touch: { ...versions.touch, version: versions.touch.version + 1 } }, tables: CHECK_READS });
		assert.ok(!otherVersion.holds('touch') && otherVersion.holds('menus'), 'touch rows of another producer version are not read: the stage is observed live');
		// Merged with a later production that holds them, the tables are left out: every route's two stages are observed live.
		await mergeDatasets([old, later], out, ['/', '/docs', '/blog']);
		const merged = await Dataset.open(out, { versions, tables: CHECK_READS});
		assert.deepEqual(merged.manifest.routes, ['/', '/docs', '/blog']);
		assert.ok(!merged.holds('touch') && !merged.holds('menus'));
	} finally {
		await Promise.all([old, later, out].map((d) => rm(d, { recursive: true, force: true })));
	}
});
