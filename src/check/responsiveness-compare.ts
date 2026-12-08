// What a first interaction or a link is held to, from both sides' timed runs: text over recorded samples, no browser.
import { HINTS } from './hints.ts';
import type { ControlTiming, Fetch, Responsiveness, Sample, Speed, SpeedName, SpeedTiming, Worst } from './responsiveness.ts';
import { DEFAULT_BUDGET_MS, msText } from './responsiveness-summary.ts';
import type { Failure } from './types.ts';
import { median, spread as medianDistance } from './stats.ts';

export const SLACK_MS = 16;
export const SLACK_RATIO = 0.1;

/**
 * A mid-range phone: Lighthouse's mobile viewport, touch input, the CPU slowed by `cpu`. Its rows are named by that nominal
 * slowdown; `rate` is the slowdown applied on this runner (calibratedRate), so a row keeps its name on every runner.
 */
export function speeds(cpu: number, rate = cpu): Speed[] {
	return [
		{ name: 'desktop', label: 'desktop', cpu: 1, viewport: { name: 'desktop', width: 1280, height: 800, isMobile: false } },
		{ name: 'throttled', label: `${cpu}x CPU, mobile`, cpu: rate, viewport: { name: 'mobile', width: 412, height: 823, isMobile: true } },
	];
}

/**
 * The benchmarkIndex (Lighthouse's) the nominal slowdown is set at: the middle of nine hosted check runners on 2026-12-07 and
 * 08 (2541, 2550, 2555, 2979, 3450, 3529, 3553, 4128, 4155). Those runners differ 1.6 times in speed, and one 4x slowdown on
 * all of them is not one phone: on the slowest (runs 47995099751 and 47965588674) the label page's port, slower than the
 * original by half on the others (button "View Code" 97 then 147 ms), timed alike.
 */
export const REFERENCE_INDEX = 3450;

/** The slowdown that makes this runner, at its benchmarkIndex, as fast as the reference runner slowed by `cpu`; never below 1. */
export function calibratedRate(cpu: number, benchmarkIndex: number): number {
	return Math.max(1, Math.round(((cpu * benchmarkIndex) / REFERENCE_INDEX) * 100) / 100);
}

/**
 * How far an old page's own runs may scatter about their middle run (twice their median distance from it, over it) for a
 * runner to tell a slower port apart. On the nine hosted runs of 2026-12-07 and 08, the controls whose verdict held in every
 * run scattered at most 0.11 where they were green; every green that hid a port slower in the other runs scattered 0.15 to
 * 0.43 (label's "View Code" 0.24, 0.42, 0.43; "Same as shipping address" 0.18, 0.24, 0.31; chain-of-thought's "View Code" 0.15,
 * 0.16, 0.21). Past it a green is not given: the control is not measured on this runner.
 */
export const NOISE_BOUND = 0.14;

/** The old runs' scatter about their middle run, from ROBUST_RUNS runs on; undefined with fewer. */
export function oldScatter(olds: readonly number[]): number | undefined {
	const reference = olds.length >= ROBUST_RUNS ? oldReference(olds) : undefined;
	return reference && reference.ms > 0 ? reference.spread / reference.ms : undefined;
}

/** A run's time, when it can be compared: a link whose next page did not show inside the window was not timed, whatever its event took. */
export function timeOf(kind: ControlTiming['kind'], s: Sample): number | undefined {
	return kind === 'navigation' && s.result === 'none' ? undefined : s.ms;
}

export interface Verdict {
	readonly ok: boolean;
	/** Another run is needed before the verdict holds: only one run exceeded. */
	readonly rerun: boolean;
	readonly oldMs?: number;
	readonly newMs?: number;
	readonly slower: boolean;
	readonly overBudget: boolean;
	readonly allowedMs?: number;
}

/** From this many old runs on, the old side is read by its middle run and how far its runs lie from it, which stalled runs cannot move. */
export const ROBUST_RUNS = 4;

/**
 * What the new runs are held to: the old page's time and how much its runs vary. With one to three runs, the slower run and
 * the gap between the runs, the safe reading of so few. With four or more, the middle run and twice the median distance of
 * the runs from it (on runs that scatter evenly, the same as the range of the middle half): on a shared runner one run in
 * about thirty-five stalls for 2 to 7 times its length (old 78, 72, 61, 360, 62 ms), and the slower run and the full range
 * would then hold the new page to 659 ms, hiding a new page three times slower in every run. Two stalled runs of five move
 * neither the middle run nor the median distance.
 */
export function oldReference(olds: readonly number[]): { readonly ms: number; readonly spread: number } | undefined {
	if (!olds.length) return undefined;
	if (olds.length < ROBUST_RUNS) return { ms: Math.max(...olds), spread: Math.max(...olds) - Math.min(...olds) };
	return { ms: median(olds), spread: 2 * medianDistance(olds) };
}

/**
 * The budget at phone speed is decided pair by pair (old then new, under the same load): a pair counts against the port when
 * its new run is over the budget and its old run is not. With few pairs most of them decide. From BUDGET_DECIDED_FROM pairs
 * on, the port is over the budget only when most pairs count against it at 95% (a one-sided sign test, p < 0.025 each way),
 * and the check keeps timing pairs in turn until that holds either way or BUDGET_MAX_RUNS pairs are taken: a port over the
 * budget in about half its pairs, whose share 15 pairs cannot put on one side of a half, is not over it, as a slower-than
 * verdict that does not reach significance is not slower. On the 2026-12-07 runs of the shadcn label page, the same port's
 * combobox "Month" read new 256, 277, 216, 206, 212 ms against old 192, 216, 180, 200, 178 ms in one run (four of five
 * pairs against it: red) and stayed under the budget in another: five pairs left that to chance.
 */
export const BUDGET_DECIDED_FROM = 6;
export const BUDGET_MAX_RUNS = 15;

/** How many of n pairs count against the port, and whether that is most of them at 95%, few of them, or not yet either. */
export function budgetPairs(old: readonly (number | undefined)[], next: readonly (number | undefined)[], budgetMs: number): { readonly against: number; readonly pairs: number; readonly decided: 'most' | 'few' | 'unsure' } {
	const pairs = next.flatMap((n, i) => (n === undefined ? [] : [{ n, o: old[i] }]));
	const against = pairs.filter((p) => p.n > budgetMs && (p.o === undefined || p.o <= budgetMs)).length;
	return { against, pairs: pairs.length, decided: signDecided(against, pairs.length) };
}

/** Whether k of n is most of them (P(X >= k) < 0.025 for X ~ Binomial(n, 1/2)), few of them (P(X <= k) < 0.025), or neither. */
export function signDecided(k: number, n: number): 'most' | 'few' | 'unsure' {
	const choose = (m: number, r: number) => {
		let c = 1;
		for (let i = 1; i <= r; i++) c = (c * (m - r + i)) / i;
		return c;
	};
	const tail = (from: number, to: number) => {
		let sum = 0;
		for (let i = from; i <= to; i++) sum += choose(n, i);
		return sum / 2 ** n;
	};
	if (n > 0 && tail(k, n) < 0.025) return 'most';
	if (n > 0 && tail(0, k) < 0.025) return 'few';
	return 'unsure';
}

/** NEW fails when every one of its runs exceeds the old time (see oldReference) by max(16 ms, 10%, how much OLD's own runs varied) or the budget, or when in most pairs (old then new, under the same load) NEW exceeds the budget and OLD does not; one run over asks for another. */
export function judge(old: readonly (number | undefined)[], next: readonly (number | undefined)[], budgetMs?: number): Verdict {
	const olds = old.filter((n): n is number => n !== undefined);
	const news = next.filter((n): n is number => n !== undefined);
	const reference = oldReference(olds);
	if (!news.length) return { ok: true, rerun: false, slower: false, overBudget: false, ...(reference ? { oldMs: reference.ms } : {}) };
	const oldMs = reference?.ms;
	const oldSpread = reference?.spread ?? 0;
	const allowedMs = oldMs !== undefined ? oldMs + Math.max(SLACK_MS, oldMs * SLACK_RATIO, oldSpread) : undefined;
	const slow = (n: number) => allowedMs !== undefined && n > allowedMs;
	const over = (n: number) => budgetMs !== undefined && n > budgetMs;
	// Over the budget where the old run of the same pair, under the same load, kept within it (or gave no time): a machine that holds neither side to it is the machine's.
	const pairs = next.flatMap((n, i) => (n === undefined ? [] : [{ n, o: old[i] }]));
	const overPair = (p: { n: number; o?: number }) => over(p.n) && (p.o === undefined || !over(p.o));
	const exceeds = (p: { n: number; o?: number }) => slow(p.n) || overPair(p);
	// Timed to six pairs or more for the budget, a control is read by most of its pairs, not every one: with fifteen pairs one
	// fast pair would otherwise hide a page slower in the other fourteen.
	const many = budgetMs !== undefined && pairs.length >= BUDGET_DECIDED_FROM;
	const all = many ? pairs.filter(exceeds).length * 2 > pairs.length : pairs.every(exceeds);
	if (all && pairs.length < 2) return { ok: false, rerun: true, newMs: news[0]!, slower: slow(news[0]!), overBudget: overPair(pairs[0]!), ...(oldMs !== undefined ? { oldMs, allowedMs: allowedMs! } : {}) };
	const overBudget = budgetMs !== undefined && pairs.length >= BUDGET_DECIDED_FROM ? budgetPairs(old, next, budgetMs).decided === 'most' : pairs.filter(overPair).length * 2 > pairs.length;
	const newMs = many ? middle(news) : all ? Math.max(...news) : overBudget ? middle(news) : Math.min(...pairs.filter((p) => !exceeds(p)).map((p) => p.n));
	const slower = many ? news.filter(slow).length * 2 > news.length : all && news.every(slow);
	return { ok: !(many ? slower : all) && !overBudget, rerun: false, newMs, slower, overBudget, ...(oldMs !== undefined ? { oldMs, allowedMs: allowedMs! } : {}) };
}

/** More than half the runs: both of two, three of five. */
export const most = (runs: readonly number[], test: (ms: number) => boolean): boolean => runs.filter(test).length * 2 > runs.length;
const middle = (runs: readonly number[]) => [...runs].sort((a, b) => a - b)[Math.floor(runs.length / 2)]!;

const kB = (bytes: number) => `${(bytes / 1024).toFixed(1)} kB`;

/** Code the interaction caused or waited on: a modulepreload, preload or prefetch hint already in the document when the pointer went down (a router's idle prefetch) is not. */
export const interactionCode = (f: Fetch): boolean => f.kind === 'code' && !f.hint;

/** Why a NEW interaction was slow, from what its runs saw: code it fetched, a runtime starting, a long task, data it waited on, cold against warm. */
export function likelyCause(samples: readonly Sample[], kind: ControlTiming['kind'], old: readonly Sample[] = []): string {
	const s = [...samples].sort((a, b) => (b.ms ?? 0) - (a.ms ?? 0))[0];
	if (!s) return 'not measured';
	const causes: string[] = [];
	if (kind === 'navigation') {
		const o = old[0];
		if (s.result === 'reloaded' && o && o.result === 'navigated') causes.push('a full page load where the old app navigates in the page (client-side), with a blank page between');
		if (s.server) {
			const oldServer = o?.server;
			const cold = s.server.warmTtfb !== undefined && s.server.ttfb > s.server.warmTtfb + 100 ? `, ${s.server.warmTtfb} ms when fetched again straight after (a cold server function)` : '';
			causes.push(`server time ${s.server.ttfb} ms to answer${cold}${oldServer ? `, old ${oldServer.ttfb} ms` : ''}${s.server.served ? ` (${s.server.served})` : ''}, outside this timing`);
			if (s.server.htmlBytes) causes.push(`${kB(s.server.htmlBytes)} of HTML`);
		}
		if (o?.prefetch && !s.prefetch) causes.push(`the old page had ${o.prefetch} prefetch hint${o.prefetch === 1 ? '' : 's'} when the pointer went down, the new one none`);
		else if (!s.prefetch) causes.push('no prefetch');
	}
	const code = s.fetches.filter(interactionCode);
	if (kind === 'in-page' && s.result === 'reloaded' && old[0] && old[0].result !== 'reloaded') causes.push('a full page load where the old app stays on the page');
	else if (kind === 'in-page' && code.length) causes.push(`code fetch: ${code.map((f) => `${f.url} (${kB(f.bytes)})`).join(', ')}`);
	if (s.evaluated.length) causes.push(`runtime start: ${s.evaluated.join(', ')} evaluated on the interaction`);
	const long = [...s.longTasks].sort((a, b) => b.ms - a.ms)[0];
	if (long) causes.push(`long task ${long.ms} ms${long.script ? `, top script ${long.script}` : ''}`);
	const data = s.fetches.filter((f) => f.kind === 'data' && !/^\/?$/.test(f.url));
	if (kind === 'in-page' && data.length) causes.push(`waits on ${data.length} data fetch${data.length === 1 ? '' : 'es'}: ${data.slice(0, 3).map((f) => f.url).join(', ')}`);
	if (s.warmMs !== undefined && s.ms !== undefined && s.ms > s.warmMs * 2 && s.ms - s.warmMs > SLACK_MS) causes.push(`first-interaction cost: ${s.ms} ms cold, ${s.warmMs} ms the second time`);
	return causes.join('; ') || 'no single cause seen: the handler itself is slower';
}

const codeBytes = (s: Sample) => s.fetches.filter(interactionCode).reduce((sum, f) => sum + f.bytes, 0);

/** The old page fetches code on this interaction too (VitePress loads its search box and index when search opens), in every run, and the new page fetches no more of it. */
function oldFetchesAlike(olds: readonly Sample[], news: readonly Sample[]): boolean {
	const inPage = (s: Sample) => s.result !== 'reloaded';
	if (!olds.length || !olds.every((s) => inPage(s) && codeBytes(s) > 0)) return false;
	const allowed = Math.min(...olds.map(codeBytes));
	return news.every((s) => !inPage(s) || codeBytes(s) <= allowed + Math.max(1024, allowed * SLACK_RATIO));
}

/** The verdict for one control at one speed from both sides' runs. */
export function speedTiming(speed: Speed, kind: ControlTiming['kind'], olds: readonly Sample[], news: readonly Sample[], budgetMs: number): SpeedTiming {
	return timing(speed, kind, olds, news, verdictFor(kind, speed, olds, news, budgetMs), budgetMs);
}

export function verdictFor(kind: ControlTiming['kind'], speed: Speed, olds: readonly Sample[], news: readonly Sample[], budgetMs: number): Verdict {
	const time = (s: Sample) => timeOf(kind, s);
	if (olds.some((s) => s.heldBack) || news.some((s) => s.heldBack)) return { ...judge(olds.map(time), news.map(time)), ok: true, rerun: false, slower: false, overBudget: false };
	// Navigation is held to the old app at the throttled speed only; the desktop figures are reported.
	if (kind === 'navigation' && speed.name !== 'throttled') return { ...judge(olds.map(time), news.map(time)), ok: true, rerun: false, slower: false, overBudget: false };
	return judge(
		olds.map(time),
		news.map(time),
		kind === 'in-page' && speed.name === 'throttled' ? budgetMs : undefined,
	);
}

function timing(speed: Speed, kind: ControlTiming['kind'], olds: readonly Sample[], news: readonly Sample[], verdict: Verdict, budgetMs: number): SpeedTiming {
	const problems: string[] = [];
	const oldMs = verdict.oldMs;
	const newMs = verdict.newMs;
	if (verdict.slower) problems.push(`slower than the old ${msText(oldMs)} by more than max(16 ms, 10%, the old runs' spread)`);
	if (verdict.overBudget) problems.push(`over the ${budgetMs} ms budget`);
	const fetched = codeProblem(kind, olds, news);
	if (fetched) problems.push(fetched);
	const spread = olds.length > 1 && news.length > 1 ? { old: range(olds), new: range(news) } : undefined;
	const noisy = problems.length ? undefined : noise(kind, olds);
	return {
		speed: speed.name,
		old: olds,
		new: news,
		...(oldMs !== undefined ? { oldMs } : {}),
		...(newMs !== undefined ? { newMs } : {}),
		...(spread ? { spread } : {}),
		ok: problems.length === 0 && !noisy,
		problems,
		...(problems.length ? { cause: likelyCause(news, kind, olds) } : {}),
		...(noisy ? { noisy } : {}),
	};
}

/** Why a first interaction that would be green was not measured on this runner: its old runs scatter past NOISE_BOUND. */
function noise(kind: ControlTiming['kind'], olds: readonly Sample[]): string | undefined {
	const ms = olds.flatMap((s) => (timeOf(kind, s) !== undefined ? [timeOf(kind, s)!] : []));
	const scatter = kind === 'in-page' ? oldScatter(ms) : undefined;
	if (scatter === undefined || scatter <= NOISE_BOUND) return undefined;
	return `not measured on this runner: the old page's own ${ms.length} runs scatter ${Math.round(scatter * 100)}% about their middle run (${msText(median(ms))}), past the ${Math.round(NOISE_BOUND * 100)}% a slower port can be told apart within`;
}

const FETCHED = 'fetched code on the first interaction: ';

function codeProblem(kind: ControlTiming['kind'], olds: readonly Sample[], news: readonly Sample[]): string | undefined {
	// A new document loads its own scripts; that is a page load, not an interaction fetching code.
	const code = news.flatMap((s) => (kind === 'in-page' && s.result !== 'reloaded' ? s.fetches.filter(interactionCode) : []));
	return code.length && !oldFetchesAlike(olds, news) ? `${FETCHED}${[...new Set(code.map((f) => `${f.url} (${kB(f.bytes)})`))].join(', ')}` : undefined;
}

function range(samples: readonly Sample[]): number {
	const values = samples.flatMap((s) => (s.ms !== undefined ? [s.ms] : []));
	return values.length > 1 ? Math.max(...values) - Math.min(...values) : 0;
}

export function worstOf(controls: readonly ControlTiming[]): Responsiveness['worst'] {
	const out: { interaction: Partial<Record<SpeedName, Worst>>; navigation: Partial<Record<SpeedName, Worst>> } = { interaction: {}, navigation: {} };
	for (const c of controls) {
		const bucket = c.kind === 'navigation' ? out.navigation : out.interaction;
		for (const t of c.speeds) {
			const current = bucket[t.speed];
			const slowestOld = Math.max(current?.slowestOld ?? -1, t.oldMs ?? -1);
			const kept = t.newMs !== undefined && (!current || (current.new ?? -1) < t.newMs) ? { control: c.control, ...(t.oldMs !== undefined ? { old: t.oldMs } : {}), new: t.newMs } : current;
			if (kept) bucket[t.speed] = { ...kept, ...(slowestOld >= 0 ? { slowestOld } : {}) };
		}
	}
	return { ...(Object.keys(out.interaction).length ? { interaction: out.interaction } : {}), ...(Object.keys(out.navigation).length ? { navigation: out.navigation } : {}) };
}

export function failuresOf(route: string, controls: readonly ControlTiming[], all: readonly Speed[], budgetMs = DEFAULT_BUDGET_MS): Failure[] {
	const failures: Failure[] = [];
	for (const c of controls) {
		for (const t of c.speeds) {
			if (t.ok) continue;
			const speed = all.find((s) => s.name === t.speed)!;
			const what = c.kind === 'navigation' ? 'navigation from' : 'first interaction with';
			const runs = (samples: readonly Sample[]) => samples.map((s) => msText(s.ms)).join(', ');
			if (!t.problems.length && t.noisy) {
				failures.push({ route, dimension: 'responsiveness', check: `${what} ${c.control} (${speed.label})`, viewport: speed.viewport.name, expected: `old and new timed apart on this runner (old runs within ${Math.round(NOISE_BOUND * 100)}% of their middle run)`, actual: `${t.noisy}; old runs ${runs(t.old)}, new runs ${runs(t.new)}`, hint: HINTS.runnerNoise });
				continue;
			}
			failures.push({
				route,
				dimension: 'responsiveness',
				check: `${what} ${c.control} (${speed.label})`,
				viewport: speed.viewport.name,
				expected: `old ${msText(t.oldMs)} (runs ${runs(t.old)}); new within max(16 ms, 10%) of it${c.kind === 'in-page' && speed.name === 'throttled' ? (t.note ? ` (the old app is over the ${budgetMs} ms budget too)` : ` and under the budget`) : ''}${c.kind === 'in-page' ? ', fetching no code' : ''}`,
				actual: `new ${msText(t.newMs)} (runs ${runs(t.new)}); likely cause: ${t.cause}; ${t.problems.join('; ')}`,
				hint: c.kind === 'navigation' ? HINTS.navigation : HINTS.responsiveness,
			});
		}
	}
	return failures;
}

const timed = (samples: readonly Sample[]) => samples.flatMap((s) => (s.ms !== undefined ? [s.ms] : []));

/**
 * One control's recorded verdict as the check holds it now. The 4x budget holds where the old app meets it; where most old runs
 * miss it the new one is held to the old alone, by the slower-than test and its confirming runs. Code counts only when the
 * interaction caused it.
 */
function held(kind: ControlTiming['kind'], t: SpeedTiming, budgetMs: number): SpeedTiming {
	let problems = [...t.problems];
	let note: string | undefined;
	let newMs = t.newMs;
	const olds = timed(t.old);
	if (kind === 'in-page' && t.speed === 'throttled' && most(olds, (ms) => ms > budgetMs)) {
		problems = problems.filter((p) => p !== `over the ${budgetMs} ms budget`);
		// The run kept is the one the old-only verdict keeps: the faster within the old app's margin, else the slower.
		newMs = judge(olds, timed(t.new)).newMs ?? newMs;
		note = `the old app is over the ${budgetMs} ms budget too, so the new one is held to the old: old ${msText(t.oldMs)}, new ${msText(newMs)}`;
	}
	if (t.new.some((s) => s.fetches.some((f) => f.kind === 'code' && !interactionCode(f)))) {
		const code = codeProblem(kind, t.old, t.new);
		problems = problems.flatMap((p) => (p.startsWith(FETCHED) ? (code ? [code] : []) : [p]));
	}
	// Judged again from the rows, so a row recorded before the bound was read holds to it too.
	const noisy = problems.length ? undefined : noise(kind, t.old);
	if (!note && noisy === t.noisy && problems.length === t.problems.length && problems.every((p, i) => p === t.problems[i])) return t;
	const { cause: _, note: __, newMs: ___, noisy: ____, ...rest } = t;
	return { ...rest, ...(newMs !== undefined ? { newMs } : {}), ok: problems.length === 0 && !noisy, problems, ...(problems.length ? { cause: likelyCause(t.new, kind, t.old) } : {}), ...(note ? { note } : {}), ...(noisy ? { noisy } : {}) };
}

/** A route's recorded timings held to the rules above; its failures are written again only when a verdict changed. */
export function judgeResponsiveness(route: string, recorded: { readonly responsiveness: Responsiveness; readonly failures: readonly Failure[] }): { responsiveness: Responsiveness; failures: Failure[] } {
	const r = recorded.responsiveness;
	const controls = r.controls.map((c) => ({ ...c, speeds: c.speeds.map((t) => held(c.kind, t, r.budgetMs)) }));
	if (controls.every((c, i) => c.speeds.every((t, k) => t === r.controls[i]!.speeds[k]))) return { responsiveness: r, failures: [...recorded.failures] };
	return { responsiveness: { ...r, controls, worst: worstOf(controls) }, failures: failuresOf(route, controls, speeds(r.cpu, r.rate), r.budgetMs) };
}
