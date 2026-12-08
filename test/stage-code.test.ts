import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { engineKey, stageCode, type StageCode } from '../src/check/stage-code.ts';

const ROOT = join(import.meta.dirname, '..');
let copy: string;
let base: StageCode;

// A copy of the checker to edit: src/ and parts/, with the repository's packages.
before(async () => {
	// Its real path: the analyzer resolves files by theirs, so a link in the temporary folder's path would make two names for one file.
	copy = await realpath(await mkdtemp(join(tmpdir(), 'stage-code-')));
	await cp(join(ROOT, 'src'), join(copy, 'src'), { recursive: true });
	await cp(join(ROOT, 'parts'), join(copy, 'parts'), { recursive: true });
	await cp(join(ROOT, 'package.json'), join(copy, 'package.json'));
	await cp(join(ROOT, 'datasets.lock'), join(copy, 'datasets.lock'));
	await symlink(join(ROOT, 'node_modules'), join(copy, 'node_modules'));
	base = await stageCode(join(copy, 'src/check/run.ts'));
});
after(() => rm(copy, { recursive: true, force: true }));

/** The stages whose key differs after `edit` changed one file of the copy, put back after. */
async function changedBy(file: string, edit: (text: string) => string): Promise<string[]> {
	const path = join(copy, file);
	const was = await readFile(path, 'utf8');
	const now = edit(was);
	assert.notEqual(now, was, `the edit changes ${file}`);
	await writeFile(path, now);
	try {
		const got = await stageCode(join(copy, 'src/check/run.ts'));
		assert.equal(got.unreadable, undefined);
		return [...base.stages].filter(([stage, key]) => got.stages.get(stage) !== key).map(([stage]) => stage).sort();
	} finally {
		await writeFile(path, was);
	}
}

const inBody = (signature: string, statement: string) => (text: string) => {
	const at = text.indexOf(signature);
	assert.ok(at >= 0, `found ${signature}`);
	const open = text.indexOf('{\n', at + signature.length);
	return `${text.slice(0, open + 2)}\t${statement}\n${text.slice(open + 2)}`;
};

test('every stage the judge can ask for has a key of its own code', async () => {
	const real = await stageCode();
	assert.equal(real.unreadable, undefined);
	for (const stage of ['load', 'states', 'journeys', 'arrival', 'retime', 'probes', 'parity', 'touch', 'menus', 'shortcuts', 'motion', 'media', 'behaviours', 'walls']) assert.ok(real.stages.get(stage), stage);
	assert.equal(new Set(real.stages.values()).size, real.stages.size, 'no two stages share a key');
});

test('the keys are the same each time they are read: nothing in the stages or the engine is left unresolved', async () => {
	const [one, two] = [await stageCode(), await stageCode()];
	assert.deepEqual([...two.stages], [...one.stages]);
	assert.equal(await engineKey(), await engineKey());
});

test('a change to the code of one stage changes that stage key only', async () => {
	assert.deepEqual(await changedBy('src/check/menus.ts', inBody('export async function observeMenus(', 'void 0;')), ['menus']);
	assert.deepEqual(await changedBy('src/check/run.ts', (t) => t.replace('names ? viewports.filter((v) => names.includes(v.name)) : viewports, engine ?', 'names ? viewports.filter((v) => names.includes(v.name)) : viewports.slice(), engine ?')), ['menus']);
});

test('the exploration is part of the journeys stages, and of no stage that does not explore', async () => {
	const changed = await changedBy('src/check/journeys.ts', inBody('export async function explore(', 'void 0;'));
	assert.ok(changed.includes('journeys'), changed.join(' '));
	assert.ok(!changed.includes('menus') && !changed.includes('load') && !changed.includes('media'), changed.join(' '));
});

test('a change to judging changes no stage key: the judge runs again from the rows', async () => {
	assert.deepEqual(await changedBy('src/check/menus-compare.ts', inBody('export function judgeMenus(', 'void 0;')), []);
});

test('a change to the harness every stage runs under changes every key', async () => {
	const changed = await changedBy('src/check/browser.ts', (t) => t.replace('export const LAUNCH = ', 'export const LAUNCH = /* edited */ '));
	assert.deepEqual(changed, [...base.stages.keys()].sort());
});

test('a stage producer that is not a plain named property makes the stages unreadable', async () => {
	const path = join(copy, 'src/check/run.ts');
	const was = await readFile(path, 'utf8');
	await writeFile(path, was.replace("\t\twall: async () => {", "\t\t['wall']: async () => {"));
	try {
		const got = await stageCode(path);
		assert.match(got.unreadable ?? '', /not a plain named property/);
		assert.equal(got.stages.size, 0);
	} finally {
		await writeFile(path, was);
	}
});
