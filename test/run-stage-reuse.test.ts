import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { incomplete, measuredOnce } from '../src/check/run-stage-reuse.ts';
import { runStageCode } from '../src/check/stage-code.ts';

const measurer = (calls: string[][], value: (route: string) => unknown = (r) => ({ route: r, ms: 1 })) => async (routes: readonly string[]) => {
	calls.push([...routes]);
	return new Map(routes.map((r) => [r, value(r)]));
};

test('a run-level measurement is taken back while its route serves the same, its code and options are the same; only the rest is measured', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'run-stage-'));
	const reuse = { dir, code: new Map([['network', 'n1']]), served: new Map([['/a', 'a1'], ['/b', 'b1']]) };
	const calls: string[][] = [];
	const first = await measuredOnce(reuse, 'network', ['/a', '/b', '/c'], { runs: 5 }, measurer(calls));
	assert.deepEqual(calls, [['/a', '/b', '/c']]);
	const taken = new Set<string>();
	const second = await measuredOnce(reuse, 'network', ['/a', '/b', '/c'], { runs: 5 }, measurer(calls), { taken });
	assert.deepEqual(calls.at(-1), ['/c'], 'a route with no served state is measured every run');
	assert.deepEqual([...taken].sort(), ['/a', '/b']);
	assert.deepEqual([...second], [...first]);
	await measuredOnce({ ...reuse, served: new Map([['/a', 'a2'], ['/b', 'b1']]) }, 'network', ['/a', '/b'], { runs: 5 }, measurer(calls));
	assert.deepEqual(calls.at(-1), ['/a'], 'what /a serves changed');
	await measuredOnce(reuse, 'network', ['/a', '/b'], { runs: 6 }, measurer(calls));
	assert.deepEqual(calls.at(-1), ['/a', '/b'], 'other options');
	await measuredOnce({ ...reuse, code: new Map([['network', 'n2']]) }, 'network', ['/b'], { runs: 5 }, measurer(calls));
	assert.deepEqual(calls.at(-1), ['/b'], "the stage's code changed");
	await measuredOnce(reuse, 'network', ['/b'], { runs: 5 }, measurer(calls), { extra: () => 'the site moved' });
	assert.deepEqual(calls.at(-1), ['/b'], 'what else it depends on changed');
});

test('a measurement that could not be taken is measured again next run', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'run-stage-'));
	const reuse = { dir, code: new Map([['lighthouse', 'l1']]), served: new Map([['/a', 'a1']]) };
	const calls: string[][] = [];
	await measuredOnce(reuse, 'lighthouse', ['/a'], {}, measurer(calls, () => ({ runs: 0, skipped: 'a side never finished a run' })));
	await measuredOnce(reuse, 'lighthouse', ['/a'], {}, measurer(calls));
	assert.equal(calls.length, 2);
	assert.ok(incomplete({ cells: [{ unavailable: 'no proxy' }] }));
	assert.ok(incomplete({ failed: true, unavailable: 'x' }));
	assert.ok(!incomplete({ ok: true, runs: [1, 2], skipped: false }));
});

test('each run-level stage has a code key of its own, the same each time it is read', async () => {
	const [one, two] = [await runStageCode(), await runStageCode()];
	assert.deepEqual([...one.keys()].sort(), ['lighthouse', 'navTiming', 'network', 'psi', 'waste']);
	assert.deepEqual([...two], [...one]);
	assert.equal(new Set(one.values()).size, one.size);
});
