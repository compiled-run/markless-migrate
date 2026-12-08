import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { applyAccepted, failureId } from '../src/check/accepted.ts';
import { withFailures } from '../src/check/compare.ts';
import type { RecordedJourney, StepResult } from '../src/check/journeys.ts';
import { confirmBudget, controlsToMeasure, fetchKind, type ControlTiming, type Responsiveness, type Sample } from '../src/check/responsiveness.ts';
import { calibratedRate, judge, likelyCause, REFERENCE_INDEX, speeds, speedTiming, timeOf, worstOf } from '../src/check/responsiveness-compare.ts';
import { headlines, summarizeResponsiveness, worstLine } from '../src/check/responsiveness-summary.ts';
import { DIMENSIONS, type Failure, type RouteResult } from '../src/check/types.ts';
import { recordResults, status, summarizeStatus } from '../src/status.ts';

const zero = { downloaded: 0, source: 0, executed: 0 };
const route = (over: Partial<RouteResult> = {}): RouteResult => ({ route: '/', ok: true, dimensions: Object.fromEntries(DIMENSIONS.map((d) => [d, 'pass'])) as RouteResult['dimensions'], failures: [], weight: { old: zero, new: zero }, visualDiffs: [], shots: [], ...over });
const step = (over: Partial<StepResult> = {}): StepResult => ({ url: '/', added: [], removed: [], requests: [], errors: [], announcements: [], focus: 'body', navigated: false, ...over });
const sample = (over: Partial<Sample> = {}): Sample => ({ result: 'changed', fetches: [], longTasks: [], evaluated: [], ...over });

test('NEW fails only when every run exceeds the slower OLD run by max(16 ms, 10%) or the budget; one run over asks for a second', () => {
	assert.deepEqual(judge([40], [50]), { ok: true, rerun: false, newMs: 50, slower: false, overBudget: false, oldMs: 40, allowedMs: 56 });
	assert.equal(judge([300], [329]).ok, true, '10% of 300 ms is more than 16 ms');
	assert.equal(judge([300], [331], undefined).rerun, true);
	assert.deepEqual(judge([40], [90]), { ok: false, rerun: true, newMs: 90, slower: true, overBudget: false, oldMs: 40, allowedMs: 56 });
	assert.deepEqual(judge([40, 44], [90, 120]), { ok: false, rerun: false, newMs: 120, slower: true, overBudget: false, oldMs: 44, allowedMs: 60 }, 'both runs over: the slower is kept');
	assert.deepEqual(judge([73, 120], [128, 159]), { ok: true, rerun: false, newMs: 128, slower: false, overBudget: false, oldMs: 120, allowedMs: 167 }, 'the old runs varied by 47 ms, so that is the noise floor');
	assert.deepEqual(judge([40, 44], [90, 50]), { ok: true, rerun: false, newMs: 50, slower: false, overBudget: false, oldMs: 44, allowedMs: 60 }, 'one run over: noise, the run within is kept');
	assert.deepEqual(judge([250, 260], [262, 270], 200), { ok: true, rerun: false, newMs: 262, slower: false, overBudget: false, oldMs: 260, allowedMs: 286 }, 'over the budget only where the old run of the same pair was too: the new app is held to the old');
	assert.deepEqual(judge([150, 160], [262, 270], 200), { ok: false, rerun: false, newMs: 270, slower: true, overBudget: true, oldMs: 160, allowedMs: 176 }, 'over the budget in pairs whose old run kept within it');
	assert.equal(judge([30], [undefined]).ok, true, 'no visible result is not a time');
});

test('a phone-speed first interaction with a run near or over the budget on either side is timed in turn until the budget is decided at 95%; one well under it is not', async () => {
	const all = speeds(4);
	const [desktop, throttled] = all;
	const control = (name: string, olds: number[], news: number[]): ControlTiming => ({
		control: `button "${name}"`,
		step: `click button "${name}"`,
		kind: 'in-page',
		speeds: [speedTiming(desktop!, 'in-page', [sample({ ms: 30 })], [sample({ ms: 30 })], 200), speedTiming(throttled!, 'in-page', olds.map((ms) => sample({ ms })), news.map((ms) => sample({ ms })), 200)],
	});
	const controls = [control('Subscription', [654, 106], [249, 182]), control('Fast', [120, 130], [140, 150])];
	const steps = controls.map((_, k) => ({ step: click('button', k ? 'Fast' : 'Subscription') }));
	const timed: string[] = [];
	await confirmBudget(controls, steps, all, async (speed, step) => (timed.push(`${speed.name} ${step.target.name}`), { o: sample({ ms: 150 }), n: sample({ ms: 260 }) }), 200);
	// Five runs a side; the new page's middle run (260 ms) is past a quarter over the budget, far enough that five decide it: no more.
	assert.deepEqual(timed, Array(3).fill('throttled Subscription'));
	const t = controls[0]!.speeds[1]!;
	// The old runs read by their middle run (150 ms), not the stalled one: every new run is past it, a slower candidate too.
	assert.deepEqual([t.old.length, t.new.length, t.ok, t.problems], [5, 5, false, ["slower than the old 150 ms by more than max(16 ms, 10%, the old runs' spread)", 'over the 200 ms budget']]);
	assert.equal(controls[1]!.speeds[1]!.new.length, 2, 'new 140 and 150 ms, under three quarters of the budget: not timed again');
});

test('4x means the same machine speed on every runner: the slowdown is set from the runner\'s benchmarkIndex, never below 1', () => {
	assert.equal(calibratedRate(4, REFERENCE_INDEX), 4);
	// The slowest and fastest hosted runners of 2026-12-07 and 08.
	assert.equal(calibratedRate(4, 2541), 2.95);
	assert.equal(calibratedRate(4, 4155), 4.82);
	assert.equal(calibratedRate(4, 500), 1);
	// Rows keep the nominal name whatever is applied.
	assert.deepEqual(speeds(4, 2.95).map((s) => [s.label, s.cpu]), [['desktop', 1], ['4x CPU, mobile', 2.95]]);
});

test('the budget near its line: a port over it in about half its pairs is timed to fifteen and is not over it; one over it in most is, whatever five runs said', async () => {
	const all = speeds(4);
	const [desktop, throttled] = all;
	const control = (olds: number[], news: number[]): ControlTiming => ({
		control: 'combobox "Month"',
		step: 'click combobox "Month"',
		kind: 'in-page',
		speeds: [speedTiming(desktop!, 'in-page', [sample({ ms: 30 })], [sample({ ms: 30 })], 200), speedTiming(throttled!, 'in-page', olds.map((ms) => sample({ ms })), news.map((ms) => sample({ ms })), 200)],
	});
	const steps = [{ step: click('combobox', 'Month') }];
	// The label page's Month: old about 200 ms, so about half its runs keep within the budget; new about 230 ms. The first
	// five pairs happen to count four against the port (red on five), the pairs after alternate.
	const first = [[192, 256], [216, 277], [180, 216], [200, 206], [178, 212]] as const;
	const near = [control(first.map(([o]) => o), first.map(([, n]) => n))];
	let k = 0;
	await confirmBudget(near, steps, all, async () => (k++, { o: sample({ ms: k % 2 ? 196 : 208 }), n: sample({ ms: 230 }) }), 200);
	const t = near[0]!.speeds[1]!;
	assert.deepEqual([t.new.length, t.problems.includes('over the 200 ms budget')], [15, false], 'nine of fifteen against it: neither most nor few at 95%, so not over');
	// A port over the budget in every pair where the old page keeps within it is decided at six pairs.
	const clear = [control([150], [260])];
	let n = 0;
	await confirmBudget(clear, steps, all, async () => (n++, { o: sample({ ms: 150 }), n: sample({ ms: 250 }) }), 200);
	assert.deepEqual([n, clear[0]!.speeds[1]!.problems.includes('over the 200 ms budget')], [5, true], 'six of six against it (P = 0.016): red, after five more pairs');
});

const journey = (name: string, steps: RecordedJourney['steps'], expected: StepResult[] = [step()]): RecordedJourney => ({ name, steps, expected });
const click = (role: string, name: string, nth = 0) => ({ action: 'click' as const, target: { role, name, nth } });

test('the controls timed are the first steps of the journeys, by pointer or typing, in-page controls before links, within the limits', () => {
	const journeys = [
		journey('click link "Docs"', [click('link', 'Docs')], [step({ navigated: true })]),
		journey('click button "Add"', [click('button', 'Add')]),
		journey('press Enter on button "Add"', [{ action: 'press', key: 'Enter', target: { role: 'button', name: 'Add', nth: 0 } }]),
		journey('click button "Menu", then click menuitem "Edit"', [click('button', 'Menu'), click('menuitem', 'Edit')]),
		journey('click button "Menu"', [click('button', 'Menu')]),
		journey('type into textbox "Search"', [{ action: 'fill', target: { role: 'textbox', name: 'Search', nth: 0 }, value: 'coffee' }]),
		journey('choose "b" in combobox "Sort"', [{ action: 'select', target: { role: 'combobox', name: 'Sort', nth: 0 }, value: 'b' }]),
		journey('press Space on checkbox "Dark"', [{ action: 'press', key: 'Space', target: { role: 'checkbox', name: 'Dark', nth: 0 } }]),
		journey('click button "Broken"', [click('button', 'Broken')], [step({ failed: 'missing' })]),
		journey('click link "Blog"', [click('link', 'Blog')], [step({ navigated: true })]),
	];
	const picked = controlsToMeasure(journeys);
	assert.deepEqual(picked.steps.map((s) => `${s.step.target.role} ${s.step.target.name} ${s.navigates ? 'link' : 'in-page'}`), ['button Add in-page', 'button Menu in-page', 'textbox Search in-page', 'link Docs link', 'link Blog link']);
	assert.deepEqual(picked.notMeasured.map((n) => n.control).sort(), ['button "Broken"', 'checkbox "Dark"', 'combobox "Sort"']);
	assert.match(picked.notMeasured.find((n) => n.control === 'checkbox "Dark"')!.reason, /only by keyboard/);
	const capped = controlsToMeasure(journeys, { maxControls: 3, maxLinks: 1 });
	assert.deepEqual(capped.steps.map((s) => s.step.target.name), ['Add', 'Menu', 'Docs']);
	assert.match(capped.notMeasured.find((n) => n.control === 'link "Blog"')!.reason, /over the 3-control limit/);
});

test('a control is judged on time and on code fetched; a text box the old app re-rendered and the new one did not is not slower for it', () => {
	const [desktop, throttled] = speeds(4);
	const typed = speedTiming(desktop!, 'in-page', [sample({ ms: 16 })], [sample({ ms: 16, result: 'none' })], 200);
	assert.equal(typed.ok, true);
	const code = speedTiming(throttled!, 'in-page', [sample({ ms: 30 })], [sample({ ms: 40, fetches: [{ url: '/c.js', kind: 'code', bytes: 2048 }] })], 200);
	assert.deepEqual([code.ok, code.problems], [false, ['fetched code on the first interaction: /c.js (2.0 kB)']]);
	assert.equal(code.cause, 'code fetch: /c.js (2.0 kB)');
	const reloads = speedTiming(desktop!, 'in-page', [sample({ ms: 16, result: 'none' })], [sample({ ms: 170, result: 'reloaded', fetches: [{ url: '/build/chunk.js', kind: 'code', bytes: 1024 }] }), sample({ ms: 173, result: 'reloaded' })], 200);
	assert.deepEqual([reloads.ok, reloads.problems, reloads.cause], [false, ['slower than the old 16 ms by more than max(16 ms, 10%, the old runs\' spread)'], 'a full page load where the old app stays on the page'], 'a button that reloads the page loads that page\'s scripts, which is not code fetched by an interaction');
	const nav = sample({ ms: 300, result: 'reloaded', fetches: [{ url: '/next.js', kind: 'code', bytes: 2048 }] });
	assert.equal(speedTiming(desktop!, 'navigation', [sample({ ms: 50, result: 'navigated' })], [nav, nav], 200).ok, true, 'navigation is judged at the throttled speed, and loading the next page is not an interaction fetching code');
	assert.equal(speedTiming(throttled!, 'navigation', [sample({ ms: 50, result: 'navigated' })], [nav, nav], 200).ok, false);
	const held = speedTiming(throttled!, 'in-page', [sample({ ms: 30, heldBack: true })], [sample({ ms: 900, heldBack: true })], 200);
	assert.deepEqual([held.ok, held.oldMs, held.newMs], [true, 30, 900], 'a held-back write is reported, not judged');
	assert.equal(speedTiming(throttled!, 'in-page', [sample({ ms: 30, heldBack: true })], [sample({ ms: 40, heldBack: true, fetches: [{ url: '/c.js', kind: 'code', bytes: 2048 }] })], 200).ok, false, 'code it fetched is still code fetched');
});

test('code an interaction fetches is allowed when the old page fetches as much on it in every run (VitePress loads its search box and index when search opens), never more', () => {
	const [, throttled] = speeds(4);
	const vitepress = sample({ ms: 28, fetches: [{ url: '/assets/chunks/VPLocalSearchBox.js', kind: 'code', bytes: 62_900 }, { url: '/assets/chunks/@localSearchIndexroot.js', kind: 'code', bytes: 576_988 }] });
	const port = sample({ ms: 32, fetches: [{ url: '/page-scripts/search.js', kind: 'code', bytes: 57_807 }, { url: '/page-scripts/search-index.js', kind: 'code', bytes: 576_988 }] });
	assert.deepEqual(speedTiming(throttled!, 'in-page', [vitepress, vitepress], [port, port], 200).problems, []);
	const more = sample({ ms: 32, fetches: [...port.fetches, { url: '/page-scripts/extra.js', kind: 'code', bytes: 80_000 }] });
	assert.match(speedTiming(throttled!, 'in-page', [vitepress, vitepress], [more, more], 200).problems.join(), /fetched code on the first interaction/, 'more code than the old page fetched');
	assert.match(speedTiming(throttled!, 'in-page', [vitepress, sample({ ms: 20 })], [port, port], 200).problems.join(), /fetched code/, 'an old run that fetched nothing: the old page does not always need it');
	const slow = sample({ ms: 90, fetches: port.fetches });
	assert.match(speedTiming(throttled!, 'in-page', [vitepress, vitepress], [slow, slow], 200).problems.join(), /slower than the old/, 'the time is still judged');
});

test('a fetch is code when it is a script or JavaScript or WebAssembly by type or name', () => {
	assert.equal(fetchKind('script', 'https://a.test/x', ''), 'code');
	assert.equal(fetchKind('other', 'https://a.test/chunk.mjs?v=1', ''), 'code');
	assert.equal(fetchKind('fetch', 'https://a.test/q', 'text/javascript; charset=utf-8'), 'code');
	assert.equal(fetchKind('fetch', 'https://a.test/api', 'application/json'), 'data');
	assert.equal(fetchKind('image', 'https://a.test/a.png', 'image/png'), 'asset');
});

test('the likely cause names code fetched, a runtime starting, the longest task and its script, data waited on, and cold against warm', () => {
	const slow = sample({ ms: 400, warmMs: 30, fetches: [{ url: '/c.js', kind: 'code', bytes: 512_000 }, { url: '/api/items', kind: 'data', bytes: 10 }], evaluated: ['/runtime.js'], longTasks: [{ ms: 90, script: '/a.js onClick (BUTTON.onclick)' }, { ms: 180, script: '/runtime.js (module-script)' }] });
	assert.equal(likelyCause([sample({ ms: 50 }), slow], 'in-page'), 'code fetch: /c.js (500.0 kB); runtime start: /runtime.js evaluated on the interaction; long task 180 ms, top script /runtime.js (module-script); waits on 1 data fetch: /api/items; first-interaction cost: 400 ms cold, 30 ms the second time');
	assert.equal(likelyCause([sample({ ms: 60, warmMs: 55 })], 'in-page'), 'no single cause seen: the handler itself is slower');
	const old = sample({ ms: 200, result: 'navigated', prefetch: 3 });
	const next = sample({ ms: 660, result: 'reloaded', server: { ttfb: 610, warmTtfb: 80, htmlBytes: 40_960, served: 'x-vercel-cache: MISS' } });
	assert.equal(likelyCause([next], 'navigation', [old]), 'a full page load where the old app navigates in the page (client-side), with a blank page between; server time 610 ms to answer, 80 ms when fetched again straight after (a cold server function) (x-vercel-cache: MISS), outside this timing; 40.0 kB of HTML; the old page had 3 prefetch hints when the pointer went down, the new one none');
});

test('a slow control keeps its failure id from run to run although its timings differ', () => {
	const f = (ms: number): Failure => ({ route: '/', dimension: 'responsiveness', check: 'first interaction with button "Add" (4x CPU, mobile)', viewport: 'mobile', expected: `old ${ms - 100} ms (runs ${ms - 100} ms)`, actual: `new ${ms} ms (runs ${ms} ms, ${ms + 3} ms); likely cause: code fetch: /big.js (559.4 kB)`, hint: 'h' });
	const origins = { old: 'o', new: 'n' };
	assert.equal(failureId(f(300), origins), failureId(f(320), origins));
	assert.notEqual(failureId(f(300), origins), failureId({ ...f(300), actual: 'new 300 ms; likely cause: long task 90 ms' }, origins));
});

test('responsiveness is skipped when not measured, and that does not stop a route whose other failures are accepted from going green', () => {
	const failure: Failure = { route: '/', dimension: 'rendered', check: 'visible text', expected: 'a', actual: 'b', hint: 'h' };
	const checked = withFailures(route(), [failure]);
	assert.equal(checked.dimensions.responsiveness, 'skipped');
	assert.equal(withFailures(route(), [], { responsiveness: { budgetMs: 200, cpu: 4, controls: [], notMeasured: [], worst: {} } }).dimensions.responsiveness, 'pass');
	const accepted = applyAccepted({ version: 1, old: 'o', new: 'n', startedAt: 'x', ok: false, routes: [checked] }, [{ route: '/', dimension: 'rendered', check: 'visible text', reason: 'copy', by: 'Jo', date: 'd' }]);
	assert.equal(accepted.routes[0]!.ok, true);
});

const timing = (control: string, kind: ControlTiming['kind'], old: number, next: number, ok = true): ControlTiming => ({
	control,
	step: `click ${control}`,
	kind,
	speeds: [
		{ speed: 'desktop', old: [], new: [], oldMs: Math.round(old / 3), newMs: Math.round(next / 3), ok: true, problems: [] },
		{ speed: 'throttled', old: [], new: [], oldMs: old, newMs: next, ok, problems: [] },
	],
});

test('the headline is the slowest first interaction and navigation on each side at 4x CPU, with each route its slowest control', () => {
	const timings = (controls: ControlTiming[]): Responsiveness => ({ budgetMs: 200, cpu: 4, controls, notMeasured: [{ control: 'combobox "Sort"', reason: 'keyboard' }], worst: worstOf(controls) });
	const home = route({ responsiveness: timings([timing('button "Add"', 'in-page', 40, 230, false), timing('button "Menu"', 'in-page', 90, 100), timing('link "Docs"', 'navigation', 213, 660, false)]) });
	const about = route({ route: '/about', responsiveness: timings([timing('button "Close"', 'in-page', 120, 60)]) });
	const summary = summarizeResponsiveness([withFailures(home, [{ route: '/', dimension: 'responsiveness', check: 'x', expected: '', actual: '', hint: '' }]), about]);
	assert.deepEqual(headlines(summary), ['First interaction: old 120 ms → new 230 ms (4x CPU); desktop old 40 ms → new 77 ms', 'Navigation: old 213 ms → new 660 ms (4x CPU); desktop old 71 ms → new 220 ms']);
	assert.equal(summary.interaction?.throttled?.newAt, '/ button "Add"');
	assert.equal(summary.interaction?.throttled?.oldAt, '/about button "Close"');
	assert.deepEqual(summary.routes.map((r) => [r.route, r.ok, r.interaction?.throttled?.control, r.navigation?.throttled?.new]), [['/', false, 'button "Add"', 660], ['/about', true, 'button "Close"', undefined]]);
	assert.equal(worstLine(home.responsiveness!), 'slowest first interaction button "Add": old 40 ms → new 230 ms; slowest navigation link "Docs": old 213 ms → new 660 ms (4x CPU); 1 not timed');
});

test('status keeps each route\'s slowest timings from its last check and shows the same headline', async () => {
	const cwd = await mkdtemp(join(tmpdir(), 'mm-timing-'));
	await mkdir(join(cwd, '.migrate'));
	await writeFile(join(cwd, '.migrate', 'inventory.json'), JSON.stringify({ routes: [{ route: '/' }] }));
	const worst = { interaction: { throttled: { control: 'button "Add"', old: 40, new: 230, slowestOld: 90 } }, navigation: { throttled: { control: 'link "Docs"', old: 213, new: 660 } } };
	await recordResults(cwd, { version: 1, old: 'o', new: 'n', startedAt: 'x', ok: true, routes: [route({ responsiveness: { budgetMs: 200, cpu: 4, controls: [], notMeasured: [], worst } })] });
	const text = summarizeStatus(await status(cwd));
	assert.match(text, /\nFirst interaction: old 90 ms → new 230 ms \(4x CPU\)\nNavigation: old 213 ms → new 660 ms \(4x CPU\)\n/);
});

test('a link whose next page did not show inside the window on the old side was not timed there: its event time is not compared with the new side\'s navigation', () => {
	const [, throttled] = speeds(4);
	const none = sample({ result: 'none', ms: 56 });
	assert.equal(timeOf('navigation', none), undefined);
	assert.equal(timeOf('in-page', none), 56, 'an in-page control that shows nothing still has its handler time');
	const t = speedTiming(throttled!, 'navigation', [none, sample({ result: 'none', ms: 112 })], [sample({ result: 'navigated', ms: 731 }), sample({ result: 'navigated', ms: 966 })], 200);
	assert.deepEqual([t.ok, t.problems], [true, []]);
	assert.equal(t.oldMs, undefined);
	const timed = speedTiming(throttled!, 'navigation', [sample({ result: 'navigated', ms: 400 }), sample({ result: 'navigated', ms: 420 })], [sample({ result: 'navigated', ms: 731 }), sample({ result: 'navigated', ms: 966 })], 200);
	assert.equal(timed.ok, false, 'a navigation the old side did time is still judged');
});
