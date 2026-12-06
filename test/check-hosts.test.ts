import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { detached, Lost, nextJob, onHost, parseHosts, planJobs, pull, settle, SSH_OPTIONS } from '../scripts/check-hosts.ts';

const routes = Array.from({ length: 40 }, (_, i) => `/r${i}`);
const timed = (ms: (i: number) => number) => {
	const costs = new Map(routes.map((r, i) => [r, ms(i)]));
	return { costs, estimates: costs };
};

test('hosts are named with their lanes, and this machine runs without ssh', () => {
	assert.deepEqual(parseHosts('localhost:4,mini-2:6,mini-1', 'mini-1').map(({ name, lanes, local }) => [name, lanes, local]), [['localhost', 4, true], ['mini-2', 6, false], ['mini-1', 1, true]]);
	assert.throws(() => parseHosts('mini-2:0'), /whole number of lanes/);
});

test('every route is checked once: in a batch, or in parts when an earlier run says it is longer than three quarters of its limit', () => {
	const jobs = planJobs({ routes, endpoints: ['/robots.txt'], redirects: ['/old'] }, { lanes: 4, batchMinutes: 40, timeoutSeconds: 3600, surveySlices: 3, survey: true, earlier: timed((i) => (i === 7 ? 4_000_000 : 600_000 + i * 1000)) });
	const checks = jobs.filter((j) => j.kind === 'check');
	assert.deepEqual(checks.flatMap((j) => j.targets.routes).sort(), routes.filter((r) => r !== '/r7').sort());
	assert.deepEqual(checks.flatMap((j) => j.targets.endpoints ?? []), ['/robots.txt']);
	assert.deepEqual(checks.flatMap((j) => j.targets.redirects ?? []), ['/old']);
	// About 40 minutes of earlier-run time each: 39 routes of 10 to 11 minutes are 11 batches, not 4.
	assert.ok(checks.length >= 10, `${checks.length} batches`);
	const surveys = jobs.filter((j) => j.kind === 'survey');
	assert.equal(surveys.length, 3);
	assert.deepEqual(surveys.flatMap((j) => j.targets.routes).sort(), [...routes].sort());
	for (const j of checks) assert.deepEqual(j.after, surveys.map((s) => s.id));
	const parts = jobs.filter((j) => j.targets.routes[0] === '/r7' && j.kind !== 'survey');
	assert.deepEqual(parts.map((j) => j.kind), ['explore', 'replay', 'replay', 'finish']);
	assert.ok(parts.every((j) => j.shard === 1001));
	assert.deepEqual(parts.at(-1)!.after, ['slice-1001-part-1', 'slice-1001-part-2']);
});

test('without earlier times the routes go in batches of what a batch holds at the mean route time', () => {
	const jobs = planJobs({ routes }, { lanes: 2, batchMinutes: 47, timeoutSeconds: 3600, surveySlices: 2, survey: false, earlier: { costs: undefined, estimates: new Map() } });
	assert.equal(jobs.filter((j) => j.kind === 'survey').length, 0);
	// 47 minutes hold 2 routes of 1385 s: 20 batches of 2.
	assert.deepEqual(jobs.map((j) => j.targets.routes.length), Array(20).fill(2));
});

test('a lane takes the survey first, then a sliced route\'s parts, then batches, and nothing before what it needs', () => {
	const jobs = planJobs({ routes }, { lanes: 2, batchMinutes: 600, timeoutSeconds: 3600, surveySlices: 2, survey: true, earlier: timed((i) => (i === 0 ? 4_000_000 : 600_000)) });
	const take = () => {
		const j = nextJob(jobs);
		if (j) j.state = 'running';
		return j?.id;
	};
	assert.deepEqual([take(), take(), take()], ['survey-1', 'survey-2', undefined]);
	for (const j of jobs) if (j.kind === 'survey') j.state = 'done';
	assert.equal(take(), 'slice-1001-explore');
	assert.match(take()!, /^check-/);
	jobs.find((j) => j.id === 'slice-1001-explore')!.state = 'done';
	assert.equal(take(), 'slice-1001-part-1');
});

test('a job whose files came back is done even when the dispatcher lost track of it; a lost job with none runs once more, then fails', () => {
	assert.deepEqual(settle({ attempts: 1 }, { exit: 0, returned: true }), { state: 'done' });
	assert.deepEqual(settle({ attempts: 1 }, { returned: true, lost: 'copying back timed out' }), { state: 'done' });
	assert.equal(settle({ attempts: 1 }, { returned: false, lost: 'mini-2 unreachable for 30 minutes' }).state, 'waiting');
	assert.match(settle({ attempts: 2 }, { returned: false, lost: 'mini-2 unreachable for 30 minutes' }).error!, /^lost twice: mini-2 unreachable/);
	assert.equal(settle({ attempts: 2 }, { returned: false, lost: 'gone' }).state, 'failed');
	// A job that ran and failed is a result: it is not run again.
	assert.deepEqual(settle({ attempts: 1 }, { exit: 6, returned: true }), { state: 'failed', error: 'exit 6' });
	assert.equal(settle({ attempts: 1 }, { exit: 0, returned: false }).state, 'waiting');
});

test('ssh closes a link that stops answering, and no call to a host outlives its deadline', async () => {
	assert.ok(SSH_OPTIONS.includes('ServerAliveInterval=15') && SSH_OPTIONS.includes('ServerAliveCountMax=4') && SSH_OPTIONS.includes('ConnectTimeout=20'));
	const here = parseHosts('localhost')[0]!;
	const t = Date.now();
	const r = await onHost(here, 'sleep 30', { quiet: true, deadlineMs: 300 });
	assert.equal(r.code, 124);
	assert.ok(Date.now() - t < 5000, `${Date.now() - t} ms`);
});

test('a job whose process goes without an exit status is lost at the next poll; one that exits is waited for; files copy back', async () => {
	const dir = mkdtempSync(join(tmpdir(), 'check-hosts-'));
	try {
		const here = { ...parseHosts('localhost')[0]!, dir };
		// The nohup shell killed before it can write the status, as a restart or a kill would leave it.
		await assert.rejects(detached(here, 'kill -9 $$', dir, { pollMs: 100 }), (e) => e instanceof Lost && /without an exit status/.test(e.message));
		assert.deepEqual(await detached(here, 'sleep 0.3; echo hi; (exit 3)', dir, { pollMs: 100 }), { code: 3, text: 'hi\n' });
		writeFileSync(join(dir, 'report.json'), '{}');
		await pull(here, dir, join(dir, 'back'));
		assert.equal(readFileSync(join(dir, 'back', 'report.json'), 'utf8'), '{}');
		await assert.rejects(pull(here, join(dir, 'nowhere'), join(dir, 'back2'), 1), Lost);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
