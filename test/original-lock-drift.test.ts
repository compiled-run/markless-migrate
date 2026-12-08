// A check reads the original's dataset only while datasets.lock matches this checker's producer code. A dataset of a version
// was made by the code that version was settled with; a change to that code with the lock left behind would compare rows the
// old code made (a step's answer read with the scrollbars' strips) with the new side as the changed code reads it (without
// them), and every step that makes the page longer goes red on the old rows alone, on identical pages.
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CHECK_READS_ANY } from '../src/data/original/read.ts';
import { lockForReading, readLock, type Lock } from '../src/data/original/lock.ts';

const behind = async (lock: Lock, table: keyof Lock['producers']): Promise<string> => {
	const dir = await mkdtemp(join(tmpdir(), 'mm-lock-'));
	const file = join(dir, 'datasets.lock');
	await writeFile(file, JSON.stringify({ ...lock, producers: { ...lock.producers, [table]: { ...lock.producers[table], closure: 'an-earlier-digest' } } }));
	return file;
};

test("a check refuses the original's dataset while the lock is behind the producers' code for a table it reads", async () => {
	const lock = await readLock();
	const file = await behind(lock, 'journeys');
	try {
		await assert.rejects(lockForReading(CHECK_READS_ANY, file), /datasets\.lock is behind the producers' code for journeys/);
	} finally {
		await rm(join(file, '..'), { recursive: true, force: true });
	}
});

test('a table the check does not read may lag, and a settled lock is read as it is', async () => {
	const lock = await readLock();
	assert.deepEqual(await lockForReading(CHECK_READS_ANY), lock);
	const file = await behind(lock, 'layout_survey');
	try {
		assert.equal((await lockForReading(CHECK_READS_ANY, file)).producers.journeys.version, lock.producers.journeys.version);
	} finally {
		await rm(join(file, '..'), { recursive: true, force: true });
	}
});
