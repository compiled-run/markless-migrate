import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Step } from '../src/check/journeys.ts';
import { timeControls, type ControlTiming, type Pair, type Sample } from '../src/check/responsiveness.ts';
import { judge, oldReference, speeds } from '../src/check/responsiveness-compare.ts';

// The noise of a timed first interaction on a shared runner, measured on the three hosted checks of ui.shadcn.com's port
// (runs 47699573443, 47746990864, 47777674471): of 510 runs in sets of five, 15 (2.9%) stalled to 2 to 7 times their set's
// middle run, and the others lay a relative 10.7% (standard deviation) about it.
const STALL = 0.029;
const SCATTER = 0.107;

function rng(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const sample = (ms: number): Sample => ({ ms: Math.round(ms), result: 'changed', fetches: [], longTasks: [], evaluated: [] });
const click = (k: number): Step => ({ action: 'click', target: { role: 'button', name: `Control ${k}`, nth: 0 } });

/** One route of `count` controls timed through the check's own stages; `slower` makes control 0 that much slower on the new page. */
async function route(random: () => number, count: number, slower = 1): Promise<ControlTiming[]> {
	const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
	const run = (base: number) => base * (1 + SCATTER * normal()) * (random() < STALL ? 2 + 5 * random() : 1);
	// Each control's time at desktop speed, and four times it slowed down, kept under the 200 ms budget so this measures the slower-than-the-old verdict.
	const bases = Array.from({ length: count }, () => 15 + 25 * random());
	const pair: Pair = async (speed, step) => {
		const k = Number(step.target.name!.split(' ')[1]);
		const base = bases[k]! * speed.cpu;
		return { o: sample(run(base)), n: sample(run(base * (k === 0 ? slower : 1))) };
	};
	return timeControls(Array.from({ length: count }, (_, k) => ({ step: click(k), navigates: false })), speeds(4), pair, 200);
}

const red = (controls: readonly ControlTiming[]) => controls.some((c) => c.speeds.some((t) => !t.ok));
const redAt = (controls: readonly ControlTiming[], k: number) => controls[k]!.speeds.some((t) => !t.ok);

test('the old side read from four runs on is its middle run and middle half: one stalled run moves neither', () => {
	assert.deepEqual(oldReference([78, 72, 61, 360, 62]), { ms: 72, spread: 20 });
	assert.deepEqual(oldReference([284, 224, 203, 228, 830]), { ms: 228, spread: 50 });
	assert.deepEqual(oldReference([678, 100, 80, 676, 103]), { ms: 103, spread: 46 }, "two stalled runs of five");
	assert.deepEqual(oldReference([40, 44]), { ms: 44, spread: 4 }, 'two runs: the slower and the gap, as before');
	// Hosted run 47777674471, /docs/ai-elements/aria/chain-of-thought: tab "Command" at 4x, new about three times slower in every run.
	const command = judge([78, 72, 61, 360, 62], [207, 238, 206, 198, 207]);
	assert.deepEqual([command.slower, command.oldMs, command.allowedMs], [true, 72, 92]);
	// The same control on run 47746990864 had no stalled old run and was red there too.
	assert.equal(judge([52, 48, 51, 49, 51], [168, 148, 147, 145, 135]).slower, true);
});

test('on identical pages with stalled runs a route of 10 controls is red at most 5% of the time, and a control twice as slow is red in at least 99% of routes (seeded, so exact)', async () => {
	const random = rng(20261207);
	const routes = 300;
	let falseRed = 0;
	let caught = 0;
	let caught15 = 0;
	for (let i = 0; i < routes; i++) {
		if (red(await route(random, 10))) falseRed++;
		if (redAt(await route(random, 10, 2), 0)) caught++;
		if (redAt(await route(random, 10, 1.5), 0)) caught15++;
	}
	// Seeded, so exact. The rule before (the old side's slower run and full range, the route's floor over every control and
	// both speeds, the runs that picked a candidate judged again) gave 1, 252 and 158 of 300 with this seed: a stalled old run
	// hid one control twice as slow in six. Timing controls near the budget until it is decided (confirmBudget) draws more runs
	// from the seed and moved 1, 297, 245 to 0, 298, 241; over seeds 1 to 6 (1,800 routes each) the two rules gave 4 and 2 false
	// reds, 1,795 and 1,788 of the twice-as-slow controls caught, and 1,471 and 1,508 of the 1.5 times slower.
	assert.deepEqual([falseRed, caught, caught15], [0, 298, 241]);
	assert.ok(falseRed / routes <= 0.05 && caught / routes >= 0.99);
});
