// A step whose journey starts on the same page with the same steps up to it is the same experiment in every journey:
// its fresh rounds are taken once and judge each journey's row, which still stands or falls on its own verdict.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { timedOnly } from '../src/check/journeys-compare.ts';
import type { Journey, StepResult } from '../src/check/journeys.ts';
import { retime, type Observe, type RetimeRound } from '../src/check/route-judge.ts';
import type { Failure } from '../src/check/types.ts';

const arrive = { action: 'click', target: { role: 'link', name: 'Calendar' } };
const arrival = (name: string): Journey => ({ name: `${name}, after arriving`, start: '/docs', steps: [arrive, { action: 'click', target: { role: 'button', name } }] }) as unknown as Journey;
const shown = (interim: boolean) => ({ requests: [], reaction: { answeredMs: 50, views: interim ? { swaps: 2, interimMs: 300, interim: ['Loading'] } : { swaps: 1, interimMs: 0, interim: [] } } }) as unknown as StepResult;

function setup(journeys: readonly Journey[], stepOf: (j: number) => number) {
	const failures = journeys.map((j, i): Failure => {
		const f: Failure = { route: '/docs/calendar', dimension: 'behaviour', check: `${j.name}: in between`, expected: '', actual: 'shows a view in between', hint: '' };
		timedOnly.set(f, { journey: i, step: stepOf(i), views: true });
		return f;
	});
	const asked: Journey[] = [];
	const o = (async (stage: string, request: { journey: Journey }) => {
		if (stage !== 'retime') throw new Error(`unexpected ${stage}`);
		asked.push(request.journey);
		return Array.from({ length: 5 }, (): RetimeRound => ({ old: [shown(false), shown(false)], next: [shown(true), shown(true)] }));
	}) as Observe;
	const olds = [0, 1].map(() => journeys.map(() => [shown(false), shown(false)]));
	const next = journeys.map(() => [shown(true), shown(true)]);
	return { failures, asked, o, olds, next };
}

test('the arriving step every arrival journey shares is timed again once, and each journey row still stands', async () => {
	const journeys = ['Today', 'Next month', 'Previous month', 'Pick', 'Range', 'Clear', 'Close'].map(arrival);
	const { failures, asked, o, olds, next } = setup(journeys, () => 0);
	const out = await retime(o, 'arrival', journeys, failures, olds, next);
	assert.equal(asked.length, 1, 'one journey replayed for the step they share');
	assert.equal(out.length, journeys.length, 'every row stands on the shared rounds');
	assert.ok(out.every((f) => f.actual.includes('showed it in 5 of 5 runs, the old in 0 of 5')), out[0]!.actual);
});

test('a step after steps that differ is timed again in its own journey', async () => {
	const journeys = ['Today', 'Next month', 'Previous month'].map(arrival);
	const { failures, asked, o, olds, next } = setup(journeys, () => 1);
	const out = await retime(o, 'arrival', journeys, failures, olds, next);
	assert.deepEqual(asked.map((j) => j.name), journeys.map((j) => j.name));
	assert.equal(out.length, 3);
});
