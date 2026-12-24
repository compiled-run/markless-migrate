// A loading bar shows once an answer takes long enough. On a busy machine that is whichever side it slows, so the step is timed again before it stands.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareJourneys } from '../src/check/journeys-compare.ts';
import type { Journey, StepResult } from '../src/check/journeys.ts';
import { retime, type Observe, type RetimeRound } from '../src/check/route-judge.ts';

const journey = { name: 'click link "Notes"', steps: [{ action: 'click', target: { role: 'link', name: 'Notes' } }] } as unknown as Journey;
/** The next page, swapped in place, with what moved while it was. */
const arrived = (...transitions: string[]) => ({ url: '/notes', navigated: true, added: [], removed: [], moved: [], requests: [], errors: [], announcements: [], dialogs: [], downloads: [], state: [], storage: [], focus: 'body', ms: 0, reaction: { changes: [], regions: [], affected: [], transitions, shift: { score: 0, x: 0, y: 0 } } }) as unknown as StepResult;
const BAR = 'div in progressbar width';

async function judged(mine: StepResult, round: (k: number) => RetimeRound) {
	const olds = [[[arrived()]], [[arrived()]]];
	const next = [[mine]];
	let asked = 0;
	const o = (async () => (asked++, Array.from({ length: 5 }, (_, k) => round(k)))) as unknown as Observe;
	const found = compareJourneys('/', olds, [journey], next);
	assert.equal(found.length, 1, JSON.stringify(found));
	return { left: await retime(o, 'main', [journey], found, olds, next), asked };
}

test('a loading bar the port showed once is let go when fresh rounds do not show it', async () => {
	const { left, asked } = await judged(arrived(BAR), () => ({ old: [arrived()], next: [arrived()] }));
	assert.equal(asked, 1);
	assert.deepEqual(left, []);
});

test('nor does it stand when both sides show it as the machine slows', async () => {
	assert.deepEqual((await judged(arrived(BAR), (k) => ({ old: [k % 2 ? arrived(BAR) : arrived()], next: [k % 2 ? arrived() : arrived(BAR)] }))).left, []);
});

test('a loading bar the port shows every time, and the original never, stands', async () => {
	const { left } = await judged(arrived(BAR), () => ({ old: [arrived()], next: [arrived(BAR)] }));
	assert.equal(left.length, 1);
	assert.match(left[0]!.actual, /progressbar width; timed again one side at a time/);
});

test('anything else that moves with the page, alone or beside the bar, stands without being timed again', async () => {
	for (const mine of [arrived('heading "Notes" color'), arrived(BAR, 'heading "Notes" color')]) {
		const { left, asked } = await judged(mine, () => ({ old: [arrived()], next: [arrived()] }));
		assert.equal(asked, 0);
		assert.equal(left.length, 1);
	}
});

/** The same step with what stood in the page before the result. */
const held = (interim: string, interimMs: number, ...transitions: string[]) => {
	const step = arrived(...transitions);
	return { ...step, reaction: { ...step.reaction, views: { swaps: 2, interimMs, interim: [interim] } } } as StepResult;
};
async function judgedLate(round: (k: number) => RetimeRound) {
	const quick = held('(part of the page gone)', 120);
	const olds = [[[quick]], [[quick]]];
	const next = [[held('Your note has been deleted.', 4233, BAR)]];
	let asked = 0;
	const o = (async () => (asked++, Array.from({ length: 5 }, (_, k) => round(k)))) as unknown as Observe;
	return { left: await retime(o, 'main', [journey], compareJourneys('/', olds, [journey], next), olds, next), asked };
}

test('the bar and the view in between that one late answer shows together are timed again together', async () => {
	const quick = held('(part of the page gone)', 120);
	assert.deepEqual(await judgedLate(() => ({ old: [quick], next: [quick] })), { left: [], asked: 1 });
	for (const every of [held('Your note has been deleted.', 4233, BAR), held('Your note has been deleted.', 4233), held('(part of the page gone)', 120, BAR)]) assert.equal((await judgedLate(() => ({ old: [quick], next: [every] }))).left.length, 1, 'either one, every time, stands');
});
