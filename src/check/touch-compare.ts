// What a finger's tap answered on each phone, old and new, judged: no browser here (judges-pure.test.ts).
import { HINTS } from './hints.ts';
import { describeTarget } from './journeys-compare.ts';
import type { RecordedJourney, StepResult, Target } from './journeys.ts';
import { SIGNIFICANCE } from './stats.ts';
import { fisherGreater } from './timing-verdicts.ts';
import type { TapEvidence } from './touch-evidence-page.ts';
import type { Failure } from './types.ts';
import { lineTemplates, sameDraw } from './noise.ts';

export type TouchProfileName = 'iphone' | 'android';

/** The phones that tap: `iphone` in WebKit, `android` in Chromium; touch.ts gives each its device's viewport and user agent. */
export const TOUCH_PROFILES: readonly { readonly name: TouchProfileName; readonly label: string; readonly engine: 'webkit' | 'chromium'; readonly device: string }[] = [
	{ name: 'iphone', label: 'an iPhone (WebKit)', engine: 'webkit', device: 'iPhone 13' },
	{ name: 'android', label: 'an Android phone (Chromium)', engine: 'chromium', device: 'Pixel 7' },
];

export interface TouchOptions {
	/** Which phones tap; default both. */
	readonly profiles?: readonly TouchProfileName[];
}

/** What one tap did: where the page ended, what appeared and disappeared, and why it could not be tapped when it could not. */
export interface Tap {
	readonly url: string;
	readonly navigated: boolean;
	readonly added: readonly string[];
	readonly removed: readonly string[];
	readonly failed?: string;
	/** What happened inside the page around the tap (touch-evidence-page.ts); kept with the row, never compared. */
	readonly evidence?: TapEvidence;
}

/** The controls of one desktop journey of clicks, tapped in turn on a freshly loaded page. */
export interface TouchControl {
	readonly targets: readonly Target[];
	/** OLD's runs, each a tap per target: one, and when it and NEW's first differ, one more per round taken in turn with NEW. */
	readonly old: readonly (readonly Tap[])[];
	readonly new: readonly Tap[];
	/** NEW's runs of those rounds, each straight after OLD's of the same round, under the same load. */
	readonly news?: readonly (readonly Tap[])[];
	/** The first round was taken with the drawn seed on both sides (freeze.ts `drawnSeed`): OLD's second run and NEW's second. */
	readonly drawn?: true;
}

export interface TouchRow {
	readonly profiles: readonly { readonly profile: TouchProfileName; readonly controls: readonly TouchControl[] }[];
}

const answeredOnDesktop = (r: StepResult | undefined) => Boolean(r && !r.failed && (r.navigated || r.added.length || r.removed.length || r.reaction?.regions.length || r.reaction?.changes.length));

/** Every desktop journey made of clicks alone (a control, and what it revealed) whose every click the old page answered, as the controls to tap in turn, once each: a click the old page answers with nothing holds a tap to nothing either. */
export function tappedControls(journeys: readonly RecordedJourney[]): Target[][] {
	const seen = new Map<string, Target[]>();
	for (const j of journeys) {
		if (j.destructive || j.start || !j.steps.length || !j.steps.every((s) => s.action === 'click') || !j.steps.every((_, k) => answeredOnDesktop(j.expected[k]))) continue;
		const targets = j.steps.map((s) => s.target);
		const key = JSON.stringify(targets);
		if (!seen.has(key)) seen.set(key, targets);
	}
	return [...seen.values()];
}

export const tapping = (targets: readonly Target[]) => targets.map((t) => `tap ${describeTarget(t)}`).join(', then ');
const answered = (t: Tap) => !t.failed && (t.navigated || t.added.length > 0 || t.removed.length > 0);
export const alike = (a: Tap, b: Tap) => a.url === b.url && a.navigated === b.navigated && same(a.added, b.added) && same(a.removed, b.removed) && Boolean(a.failed) === Boolean(b.failed);
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * What a tap's evidence says happened inside the page, for the report, without its times so the same tap reads the same in
 * every run (the times stay in the stored row's `timing`): `hit button "Menu" (complete); listening click 1; events
 * touchstart, click prevented; ran click on div#root x1`.
 */
export function inside(t: Tap | undefined): string {
	const e = t?.evidence;
	if (!e) return 'not read';
	return `hit ${e.hit}${e.onTarget ? '' : ' (not the control)'} (${e.ready}); listening ${e.listening || 'none'}; events ${e.events.join(', ') || 'none'}; ran ${e.ran.join(', ') || 'none'}`;
}

function describe(t: Tap): string {
	if (t.failed) return t.failed;
	if (!answered(t)) return 'nothing changes';
	const parts = [...(t.navigated ? [`goes to ${t.url}`] : []), ...t.added.slice(0, 3).map((l) => `+ ${l}`), ...t.removed.slice(0, 3).map((l) => `- ${l}`)];
	const more = t.added.length + t.removed.length - Math.min(3, t.added.length) - Math.min(3, t.removed.length);
	return `${parts.join(' | ')}${more > 0 ? ` (and ${more} more)` : ''}`;
}

/**
 * Red when a tap answered on OLD and NEW answers it otherwise: with nothing, or with other content or another page. Lines
 * OLD's answering taps disagree on are its own and not compared. With rounds taken in turn, a tap stands only when NEW misses
 * it significantly more often than OLD under the same load (one-sided Fisher exact): a tap a busy machine made before the
 * page was ready, on either side, is the machine's.
 */
export function judgeTouch(route: string, row: TouchRow): Failure[] {
	const failures: Failure[] = [];
	for (const { profile, controls } of row.profiles) {
		const p = TOUCH_PROFILES.find((x) => x.name === profile)!;
		for (const c of controls) {
			const news = [c.new, ...(c.news ?? [])];
			for (const [k, target] of c.targets.entries()) {
				const olds = c.old.map((run) => run[k]);
				const answering = olds.filter((t): t is Tap => Boolean(t && answered(t)));
				// A tap OLD itself could not make, or that changed nothing, holds the port to nothing; the taps after it are another state's.
				if (!answering.length || (news.length === 1 ? answering.length < olds.length : answering.length * 2 <= olds.length)) break;
				const steady = answering.reduce((s, t) => ({ ...s, navigated: s.navigated && t.navigated, url: s.url === t.url ? s.url : '' }));
				// Each line as OLD's answering taps show it (noise.ts): a line they agree on is held exactly, one they vary in is held
				// to what varied, and a value drawn at random (OLD's second tap is taken with the drawn seed) to its shape. A line
				// some of them lack is not held.
				const lines = (side: 'added' | 'removed') => lineTemplates(answering[0]![side], ...answering.slice(1).map((t) => t[side])).filter((m) => !m.optional);
				const held = { added: lines('added'), removed: lines('removed') };
				const has = (n: Tap) => (['added', 'removed'] as const).every((side) => held[side].every((m) => n[side].some((l) => m.test(l))));
				// What the port's tap lacks of what the original's answers with: the lists printed are cut short, and can read alike up to there.
				const lacks = (n: Tap) => (n.failed || !answered(n) ? [] : (['added', 'removed'] as const).flatMap((side) => held[side].filter((m) => !n[side].some((l) => m.test(l))).flatMap((m) => answering[0]![side].find((l) => m.test(l)) ?? []).map((l) => `${side === 'added' ? '+' : '-'} ${l}`)));
				const matches = (n: Tap | undefined) => Boolean(n && !n.failed && answered(n) && has(n) && !(steady.url !== '' && steady.navigated && (n.url !== steady.url || !n.navigated)));
				const taps = news.map((run) => run[k]);
				// NEW's first round is taken with the drawn seed too: a value the original draws that the port writes the same under
				// both seeds is a constant standing in for a draw, and that tap does not answer as the original does.
				const constant = (n: Tap | undefined, other: Tap | undefined) => Boolean(n && other && (['added', 'removed'] as const).some((side) => held[side].some((m) => m.drawn && n[side].some((l) => m.test(l) && other[side].some((o) => m.test(o) && sameDraw(m, l, o))))));
				const fixed = c.drawn === true && constant(taps[1], taps[0]);
				const missed = taps.filter((n) => !matches(n)).length;
				if (fixed && !missed) {
					// Seeded, so no load makes it: red without the rounds' test.
					failures.push({ route, dimension: 'behaviour', check: `${tapping(c.targets.slice(0, k + 1))} on ${p.label}`, viewport: p.name, expected: `${describe(answering[0]!)}, with a value drawn anew under another seed`, actual: `${describe(taps[1]!)}, the same value under both seeds: a constant standing in for a draw`, hint: HINTS.touch });
					break;
				}
				if (!missed) continue;
				const first = taps.find((n) => !matches(n)) ?? { url: '', navigated: false, added: [], removed: [], failed: 'an earlier tap could not be made' };
				const p0 = news.length > 1 ? fisherGreater(olds.length - answering.length, olds.length, missed, taps.length) : 0;
				if (p0 >= SIGNIFICANCE) continue;
				const rounds = news.length > 1 ? `; in turn under the same load, the old page answered ${answering.length} of ${olds.length} taps, the new page ${taps.length - missed} of ${taps.length} (p = ${p0.toFixed(3)})` : '';
				const why = first.evidence || answering[0]!.evidence ? `; inside the new page: ${inside(first)}; inside the old page: ${inside(answering[0])}` : '';
				const lacking = lacks(first);
				failures.push({ route, dimension: 'behaviour', check: `${tapping(c.targets.slice(0, k + 1))} on ${p.label}`, viewport: p.name, expected: describe(answering[0]!), actual: `${first.failed ? `it could not be tapped: ${first.failed}` : !answered(first) ? `nothing changes: ${describeTarget(target)} answers a mouse click but not a tap` : describe(first)}${lacking.length ? `; without ${lacking.slice(0, 3).join(' | ')}${lacking.length > 3 ? ` (and ${lacking.length - 3} more)` : ''}` : ''}${rounds}${why}`, hint: HINTS.touch });
				break;
			}
		}
	}
	return failures;
}
