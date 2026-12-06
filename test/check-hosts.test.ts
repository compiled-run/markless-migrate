import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextJob, parseHosts, planJobs } from '../scripts/check-hosts.ts';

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
