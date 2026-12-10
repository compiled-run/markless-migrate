import assert from 'node:assert/strict';
import test from 'node:test';
import { branchesToCheck, staleRuns, type BranchState, type QueueRun } from '../scripts/stale-queue-runs.ts';

const run = (id: number, branch: string, status = 'queued', event = 'merge_group'): QueueRun => ({ id, name: 'CI', event, status, branch });

// Shaped on 2026-12-09 19:30Z: a rebuild left pr-972, pr-973 and pr-975 each with an old run beside the new group's run.
test('an open merge_group run whose queue branch is gone is stale; the live group of the same pull request is not', () => {
	const runs = [
		run(1, 'gh-readonly-queue/main/pr-972-bdad', 'queued'),
		run(2, 'gh-readonly-queue/main/pr-972-a9eb', 'queued'),
		run(3, 'gh-readonly-queue/main/pr-975-7aeb', 'in_progress'),
		run(4, 'gh-readonly-queue/main/pr-975-6cca', 'in_progress'),
		run(5, 'gh-readonly-queue/main/pr-973-92a7', 'waiting'),
	];
	const branches = new Map<string, BranchState>([
		['gh-readonly-queue/main/pr-972-bdad', 'gone'],
		['gh-readonly-queue/main/pr-972-a9eb', 'live'],
		['gh-readonly-queue/main/pr-975-7aeb', 'gone'],
		['gh-readonly-queue/main/pr-975-6cca', 'live'],
		['gh-readonly-queue/main/pr-973-92a7', 'gone'],
	]);
	assert.deepEqual(staleRuns(runs, branches).map((r) => r.id), [1, 3, 5]);
});

test('every state that holds or waits for a runner is swept; a finished run is not', () => {
	const gone = new Map<string, BranchState>([['q', 'gone']]);
	for (const status of ['requested', 'waiting', 'pending', 'queued', 'in_progress']) assert.equal(staleRuns([run(1, 'q', status)], gone).length, 1, status);
	assert.equal(staleRuns([run(1, 'q', 'completed')], gone).length, 0);
});

test('only merge_group runs are swept, and a run listed under two states is cancelled once', () => {
	const gone = new Map<string, BranchState>([['q', 'gone'], ['feature', 'gone']]);
	assert.deepEqual(staleRuns([run(1, 'feature', 'queued', 'push'), run(2, 'feature', 'queued', 'pull_request')], gone), []);
	assert.deepEqual(staleRuns([run(7, 'q', 'queued'), run(7, 'q', 'in_progress')], gone).map((r) => r.id), [7]);
});

// The lookup answers live or gone; an error throws before any cancel. A branch the sweep never looked up (its run was
// listed after the lookups) and a run with no branch are kept, so a live group is never cancelled for want of an answer.
test('a branch not known to be gone is never taken for gone', () => {
	assert.deepEqual(staleRuns([run(1, 'q')], new Map()), []);
	assert.deepEqual(staleRuns([run(1, '')], new Map([['', 'gone']])), []);
});

test('each open merge_group branch is looked up once', () => {
	const runs = [run(1, 'a'), run(2, 'a', 'in_progress'), run(3, 'b'), run(4, 'c', 'completed'), run(5, 'd', 'queued', 'push'), run(6, '')];
	assert.deepEqual(branchesToCheck(runs), ['a', 'b']);
});
