// How a press feels on the original and on the port, judged: no browser here.
import type { PageLook, Stay } from './feel-page.ts';
import type { Failure } from './types.ts';

/**
 * A first reaction later than the original's by more than this is noticed. People told a delay on a mouse apart from none at
 * about 60 ms (Forch and others 2017; 34 to 137 ms from person to person) and on a tap at 69 ms (Deber and others 2015).
 */
export const FIRST_MS = 50;
/** A finished change later by more than this, and by more than LAST_SHARE of the original's own time, is noticed. */
export const LAST_MS = 100;
export const LAST_SHARE = 0.2;
/** Delay added to every request of both sides, one after another. */
export const DELAYS: readonly number[] = [0, 100, 300];
/** Each added millisecond of delay that comes back in the answer, as round trips: a port that waits this many more than the original waits for the network where it does not. */
const TRIPS = 0.6;
/** An animation is seen as one when it is drawn in at least this many steps over at least this long. */
const STEPS = 3;
const MOVES_MS = 60;
/** Something shown again within this distance is in its place. */
const PLACE = 6;

/** What is done on a page, as both sides can do it. */
export interface FeelStep {
	/** In words, as a person would be told to repeat it: `press button "New Deal"`. */
	readonly label: string;
	/** The shortest way to it from the page freshly loaded, when that is not every step before it. */
	readonly repeat?: string;
	/** What the page says at the end is compared as well: a message the original gives. */
	readonly words?: boolean;
	/** Two acts without waiting for the first to be answered. */
	readonly fast?: boolean;
}

/** One step on one side once. */
export interface FeelRun extends Partial<PageLook> {
	readonly url?: string;
	/** Requests started after the press, `ms after it, method and path`; the first few. */
	readonly requests?: readonly (readonly [ms: number, what: string])[];
	readonly failed?: string;
}

/** One control's steps on both sides, run by run: `runs[i].old[k]` is step k. */
export interface FeelScenario {
	readonly control: string;
	readonly steps: readonly FeelStep[];
	readonly runs: readonly { readonly delay: number; readonly old: readonly FeelRun[]; readonly new: readonly FeelRun[] }[];
	/** Frames of the first step found worse, taken in a run of their own. */
	readonly frames?: readonly { readonly step: number; readonly delay: number; readonly offsets: readonly number[]; readonly old: readonly Buffer[]; readonly new: readonly Buffer[] }[];
}

export interface FeelRow {
	readonly viewport: string;
	readonly scenarios: readonly FeelScenario[];
	/** Controls of the page not pressed, and why. */
	readonly leftOut: readonly string[];
}

export interface FeelFinding {
	readonly control: string;
	readonly step: number;
	/** What is done, from a page freshly loaded. */
	readonly repeat: string;
	/** What the person sees, the most noticeable first. */
	readonly sees: readonly string[];
	/** The kinds of fault behind `sees`: a later step of the same control with no kind of its own is told under this one. */
	readonly kinds: readonly string[];
	/** Other steps of the control that show the same. */
	readonly also?: readonly string[];
	readonly delay: number;
	readonly first?: readonly [old: number, next: number];
	readonly last?: readonly [old: number, next: number];
	/** What the port asked for after the press, when it waits for the network. */
	readonly requests?: readonly string[];
	/** How noticeable it is, in ms: the lateness, and a fixed weight for what flashes, is lost or is missing. */
	readonly weight: number;
}

export interface FeelSummary {
	readonly controls: number;
	readonly presses: number;
	readonly runs: number;
	readonly findings: readonly FeelFinding[];
	readonly notCompared: readonly string[];
	readonly leftOut: readonly string[];
}

export const median = (values: readonly number[]): number => {
	const s = [...values].sort((a, b) => a - b);
	return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2) : NaN;
};

const shownAt = (s: Stay | undefined) => Boolean(s && s[1] > 0 && s[6] >= 0.1);
const startOf = (stays: readonly Stay[]) => stays.filter((s) => s[0] < 0).at(-1);
const near = (a: Stay, b: Stay) => Math.abs(a[2] - b[2]) <= PLACE && Math.abs(a[3] - b[3]) <= PLACE;

export interface LayerMove {
	readonly way: 'opens' | 'closes';
	readonly start: number;
	readonly end: number;
	readonly steps: number;
}

/** How a layer came or went: when it began, when it was done, in how many drawn steps. */
export function layerMove(stays: readonly Stay[]): LayerMove | undefined {
	const was = startOf(stays);
	const after = stays.filter((s) => s[0] >= 0);
	const now = after.at(-1);
	if (!now) return undefined;
	const [before, end] = [Boolean(was && was[1] > 0), now[1] > 0];
	if (before === end) return undefined;
	return { way: end ? 'opens' : 'closes', start: after[0]![0], end: now[0], steps: after.length };
}

const animated = (m: LayerMove) => m.steps >= STEPS && m.end - m.start >= MOVES_MS;

/** How far from its last place something was drawn, at its last size. */
const travel = (places: readonly Stay[]) => Math.max(0, ...places.filter((s) => s[1] === places.at(-1)![1] && !near(s, places.at(-1)!)).map((s) => Math.hypot(s[2] - places.at(-1)![2], s[3] - places.at(-1)![3])));
const travels = (run: FeelRun) => Math.max(0, ...Object.entries(run.tracks ?? {}).filter(([k, s]) => k.startsWith('text:') && !shownAt(startOf(s))).map(([, s]) => travel(s.filter((x) => x[0] >= 0 && shownAt(x)))));

/** A picture written into the page itself has no name but its length. */
const pictured = (name: string) => (/^data \d+$/.test(name) ? 'a picture written into the page' : `picture "${name}"`);

/** What one run showed that a person would call a flash, a jump or a loss: a key for matching runs, and the words. `moves`: how far the original's own new texts travel to their place, as in a dialog that slides in. */
export function oddities(run: FeelRun, moves = 0): Map<string, string> {
	const out = new Map<string, string>();
	const lines = new Map<string, { ms: number; whats: string[] }>();
	const group = (key: string, ms: number, what: string) => {
		const g = lines.get(key) ?? lines.set(key, { ms: 0, whats: [] }).get(key)!;
		g.ms = Math.max(g.ms, ms);
		g.whats.push(what);
	};
	for (const [key, stays] of Object.entries(run.tracks ?? {})) {
		const [kind, ...rest] = key.split(':');
		const what = rest.join(':');
		if (kind === 'box' || kind === 'field' || kind === 'layer') continue;
		const was = startOf(stays);
		const after = stays.filter((s) => s[0] >= 0);
		const end = after.at(-1) ?? was;
		if (kind === 'spinner') {
			if (!shownAt(was)) {
				const from = after.find(shownAt);
				if (from) group('spinner', span(after, shownAt, run), 'a spinner or placeholder');
			}
			continue;
		}
		if (kind === 'blank') {
			const ms = span(after, (s) => s[1] > 0, run);
			if (ms >= 8) group('blank', ms, pictured(what));
			continue;
		}
		const name = kind === 'image' ? pictured(what) : kind === 'icon' ? 'an icon' : `"${what}"`;
		if (shownAt(was) && shownAt(end) && near(was!, end!)) {
			const gone = after.findIndex((s) => !shownAt(s));
			if (gone >= 0) {
				const back = after.slice(gone).find(shownAt);
				if (back) group(kind === 'image' ? 'image blinks' : 'blinks', back[0] - after[gone]![0], name);
			} else if (kind !== 'icon') {
				const away = after.filter((s) => s[1] === was![1] && !near(s, was!));
				if (away.length && away.length <= 2) group('jumps', Math.max(...away.map((s) => Math.hypot(s[2] - was![2], s[3] - was![3]))), name);
			}
		} else if (!shownAt(was) && !shownAt(end) && after.some(shownAt)) {
			if (kind === 'text') group('passes', span(after, shownAt, run), name);
		} else if (!shownAt(was) && shownAt(end) && kind === 'text') {
			// New on the page and put elsewhere first: one or two places, not a slide drawn step by step.
			const places = after.filter(shownAt);
			const came = after.findIndex(shownAt);
			const gap = after.findIndex((s, i) => i > came && !shownAt(s));
			if (gap >= 0) {
				group('blinks', after.slice(gap).find(shownAt)![0] - after[gap]![0], name);
				continue;
			}
			const px = travel(places);
			// A busy machine draws a slide in two or three places, so the number of places alone does not tell a slide from a jump.
			if (px > moves + PLACE && places.filter((s) => s[1] === end![1] && !near(s, end!)).length <= 2 && places.length <= 4) group('settles', px, name);
		}
	}
	const some = (whats: readonly string[]) => `${whats.slice(0, 3).join(', ')}${whats.length > 3 ? ` and ${whats.length - 3} more` : ''}`;
	for (const [key, { ms, whats }] of lines) {
		const n = Math.round(ms);
		if (key === 'image blinks') out.set(key, `${some(whats)} goes away and comes back (${n} ms)`);
		if (key === 'blinks') out.set(key, `${some(whats)} goes away and comes back (${n} ms)`);
		if (key === 'blank') out.set(key, `a picture's place stays empty for ${n} ms: ${some(whats)}`);
		if (key === 'spinner') out.set(key, `a spinner or placeholder shows for ${n} ms`);
		if (key === 'jumps') out.set(key, `${some(whats)} jumps ${n} px and back`);
		if (key === 'settles') out.set(key, `${some(whats)} is first drawn ${n} px from its place`);
		if (key === 'passes') out.set(key, `${some(whats)} shows on the way for ${n} ms and goes`);
	}
	const [from, furthest, to] = run.scroll ?? [0, 0, 0];
	if (Math.abs(furthest - to) > 8 && Math.abs(furthest - from) > 8) out.set('scrolls', `the page scrolls by itself, ${Math.round(furthest - from)} px and back`);
	return out;
}

/** How long, after the press, the track is in a place `on` holds for. */
function span(after: readonly Stay[], on: (s: Stay) => boolean, run: FeelRun): number {
	let total = 0;
	const end = Math.max(run.last ?? 0, run.ownLast ?? 0, after.at(-1)?.[0] ?? 0);
	for (const [i, s] of after.entries()) if (on(s)) total += (after[i + 1]?.[0] ?? end) - s[0];
	return total;
}

/** An icon no larger than this is no content of its own. */
const ICON = 48;
/** An element whose size changes again within this is still growing: a busy machine draws a zoom in frames 60 to 80 ms apart. */
const GROWS_MS = 120;

/** One moment at which content came: when, and what came first. */
export interface Piece {
	readonly at: number;
	readonly what: string;
}

/**
 * The separate moments after the press at which something appears or changes size, until the page is still. Changes less than
 * `apart` ms after the one before are one moment; an element that grows frame by frame is one, at its start. Fades and moves
 * are none.
 */
export function pieces(run: FeelRun, apart = FIRST_MS): Piece[] {
	const came: Piece[] = [];
	for (const [key, stays] of Object.entries(run.tracks ?? {})) {
		const [kind, ...rest] = key.split(':');
		// A box is named by its size, so one that grows is another at each frame; what stands in it tells.
		if (kind === 'spinner' || kind === 'box' || kind === 'blank') continue;
		const what = kind === 'text' ? `"${rest.join(':')}"` : kind === 'image' ? pictured(rest.join(':')) : kind === 'icon' ? 'an icon' : kind === 'field' ? `the field "${rest.join(':')}"` : `the ${rest.join(':')}`;
		// A small icon comes with its words, or is a spinner, whose outline changes at every turn; a chart is large.
		if (kind === 'icon' && Math.max(...stays.map((s) => Math.min(s[4], s[5]))) <= ICON) continue;
		let was = startOf(stays);
		let grew = -Infinity;
		for (const s of stays) {
			if (s[0] < 0) continue;
			if (s[1] > (was?.[1] ?? 0)) came.push({ at: s[0], what });
			else if (was && s[1] === was[1] && (Math.abs(s[4] - was[4]) > 2 || Math.abs(s[5] - was[5]) > 2)) {
				if (s[0] - grew > GROWS_MS) came.push({ at: s[0], what });
				grew = s[0];
			}
			// What comes in growing is one moment, not two.
			if (s[1] > (was?.[1] ?? 0)) grew = s[0];
			was = s;
		}
	}
	came.sort((a, b) => a.at - b.at);
	// Told by its words where it has any.
	const told = (from: Piece) => came.filter((c) => c.at >= from.at && c.at - from.at < 17).find((c) => c.what.startsWith('"')) ?? from;
	return came.filter((c, i) => !i || c.at - came[i - 1]!.at > apart).map((c) => ({ at: c.at, what: told(c).what }));
}
/** When the last of them came. */
const filled = (run: FeelRun): number => pieces(run, 0).at(-1)?.at ?? 0;

const lasting = new Set(['layer:dialog', 'layer:alertdialog', 'layer:menu', 'layer:listbox', 'layer:backdrop']);
/** The layers open once the step is over. */
export const openAtEnd = (run: FeelRun): string => Object.entries(run.tracks ?? {}).filter(([k, s]) => lasting.has(k) && shownAt(s.at(-1))).map(([k]) => k.slice(6)).sort().join(', ');

/** The two times of a run: the first change a person sees away from the pressed control (on it, when nothing else changes), and the last. */
export function times(run: FeelRun, own: boolean): { first?: number; last?: number } {
	const first = own ? (run.own ?? run.first) : (run.first ?? run.own);
	const last = own ? (run.ownLast ?? run.last) : (run.last ?? run.ownLast);
	return { ...(first === undefined ? {} : { first }), ...(last === undefined ? {} : { last }) };
}

const WEIGHT: Record<string, number> = { 'image blinks': 250, blank: 200, blinks: 250, spinner: 150, jumps: 200, settles: 200, passes: 150, scrolls: 250, network: 200, silent: 400, gone: 400, pieces: 250, fade: 180, focus: 60, rebuilt: 20, ends: 400, lost: 400 };

/** The words on the page at the end that were not there at the press. */
export const newWords = (run: FeelRun): string[] => Object.entries(run.tracks ?? {}).filter(([k, s]) => k.startsWith('text:') && shownAt(s.at(-1)) && s.at(-1)![1] > (startOf(s)?.[1] ?? 0)).map(([k]) => k.slice(5));
/** As the page hashes each thing it keeps. */
export const hashOf = (s: string): string => {
	let h = 5381;
	for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
	return (h >>> 0).toString(36);
};
/** How many more boxes are ticked than at the press; none to tell when it is not the same list any more. */
export const ticks = (run: FeelRun): number | undefined => (run.boxes && run.boxes[0] > 0 && run.boxes[0] === run.boxes[2] ? run.boxes[3] - run.boxes[1] : undefined);
/** The messages (toasts, alerts) still shown at the end. */
export const noticesAtEnd = (run: FeelRun): string[] => Object.entries(run.tracks ?? {}).filter(([k, s]) => /^layer:(status|alert|notice)$/.test(k) && shownAt(s.at(-1))).map(([k]) => k.slice(6));

/** What the original's answer was, for a port that gives none. */
function showed(run: FeelRun): string {
	const came = Object.entries(run.tracks ?? {}).filter(([k, s]) => /^(text|image|layer):/.test(k) && s.some((x) => x[0] >= 0) && shownAt(s.at(-1)) && !shownAt(startOf(s))).map(([k]) => (k.startsWith('text:') ? `"${k.slice(5)}"` : `the ${k.split(':')[1]}`));
	return came.length ? `shows ${came.slice(0, 3).join(', ')}` : 'answers';
}

type Side = 'old' | 'new';

/** One step of one control over its runs. `strict` is the verdict; without it, one run is enough to look again. */
export function judgeStep(scenario: FeelScenario, k: number, strict = true): FeelFinding | string | undefined {
	const step = scenario.steps[k]!;
	const repeat = step.repeat ?? scenario.steps.slice(0, k + 1).map((s) => s.label).join(', then ');
	const made = scenario.runs.filter((r) => r.old[k] && r.new[k]);
	if (!made.length) return undefined;
	const oldFailed = made.find((r) => r.old[k]!.failed);
	if (oldFailed) return `${repeat}: the original could not be used so: ${oldFailed.old[k]!.failed}`;
	const newFailed = made.find((r) => r.new[k]!.failed);
	if (newFailed) return `${repeat}: the port could not be used so: ${newFailed.new[k]!.failed}`;
	const of = (side: Side, delay?: number) => made.filter((r) => delay === undefined || r.delay === delay).map((r) => r[side][k]!);
	const delays = [...new Set(made.map((r) => r.delay))].sort((a, b) => a - b);
	const own = of('old').filter((r) => r.first === undefined).length * 2 > made.length;
	const at = (side: Side, delay: number, which: 'first' | 'last') => of(side, delay).map((r) => times(r, own)[which]).filter((x): x is number => x !== undefined);
	const answered = (side: Side) => of(side).filter((r) => times(r, own).first !== undefined).length;
	const sees: { kind: string; text: string; weight: number }[] = [];
	const say = (kind: string, text: string, extra = 0, of = kind) => sees.push({ kind: of, text, weight: WEIGHT[kind]! + extra });
	if (!answered('old')) return undefined;
	// Enough runs show it on the port, and next to none on the original.
	const often = (n: number, all = made.length) => (strict ? n * 5 >= all * 3 : n > 0);
	const seldom = (n: number, all = made.length) => n * 5 <= all;
	/** On the port in most runs and on the original in next to none: over all runs, or in every run of one delay, as what shows only on a slow connection does. */
	const only = (test: (r: FeelRun) => boolean, old: (r: FeelRun) => boolean = test) =>
		(often(of('new').filter(test).length) && seldom(of('old').filter(old).length)) ||
		delays.some((d) => of('new', d).length >= (strict ? 3 : 1) && of('new', d).every(test) && !of('old', d).some(old));
	if (answered('old') === made.length && often(made.length - answered('new'))) say('silent', `nothing answers the press within ${PATIENCE / 1000} s; the original ${showed(of('old')[0]!)}`);

	let worst: { delay: number; late: number } | undefined;
	const waits: string[] = [];
	const slope = (side: Side, which: 'first' | 'last') => {
		const [low, high] = [delays[0]!, delays.at(-1)!];
		return high - low >= 200 ? (median(at(side, high, which)) - median(at(side, low, which))) / (high - low) : NaN;
	};
	/** The original's own round trips, from its fastest runs: what the added delay adds to every one. */
	const trips = (which: 'first' | 'last') => (delays.length > 1 ? Math.max(0, Math.round((Math.min(...at('old', delays.at(-1)!, which)) - Math.min(...at('old', delays[0]!, which))) / (delays.at(-1)! - delays[0]!))) : 0);
	for (const which of ['first', 'last'] as const) {
		for (const delay of delays) {
			const [o, n] = [at('old', delay, which), at('new', delay, which)];
			if (!o.length || !n.length || (strict && Math.min(o.length, n.length) < 3)) continue;
			const [a, b] = [median(o), median(n)];
			const limit = which === 'first' ? FIRST_MS : Math.max(LAST_MS, a * LAST_SHARE);
			// Later in every pair but one in five as well, so one slow run on either side decides nothing.
			const pairs = o.map((x, i) => n[i] !== undefined && n[i]! - x > limit / 2).filter(Boolean).length;
			// And the original is not itself that late now and then: a change that comes early or late by chance has two medians.
			const asLate = made.map((r) => ({ d: r.delay, t: times(r.old[k]!, own)[which] })).filter((x) => x.t !== undefined).map((x) => x.t! + trips(which) * (delay - x.d));
			if (strict && asLate.filter((x) => x > b - limit / 2).length * 5 > asLate.length) continue;
			if (b - a > limit && pairs * 5 >= Math.min(o.length, n.length) * 4 && (!worst || b - a > worst.late)) worst = { delay, late: b - a };
		}
		const [a, b] = [slope('old', which), slope('new', which)];
		// Every run but one in five waits, not the median alone.
		const [low, high] = [delays[0]!, delays.at(-1)!];
		const slow = at('new', high, which);
		const base = median(at('new', low, which));
		if (b - a >= TRIPS && slow.filter((x) => (x - base) / (high - low) - a >= TRIPS * 0.8).length * 5 >= slow.length * 4) waits.push(`${which === 'first' ? 'the first change' : 'the finished change'} waits for the network, about ${Math.max(1, Math.round(b))} round trip${Math.round(b) > 1 ? 's' : ''}; the original waits for ${Math.round(a) < 1 ? 'none' : `${Math.round(a)}`}`);
	}
	// Filled in in more steps than the original, or by a last one that comes later. The original's are counted closer together, so
	// two changes about FIRST_MS apart on both sides are not one there and two here.
	let slowest: { delay: number; more: number; late: number } | undefined;
	for (const d of delays) {
		const [o, n] = [of('old', d), of('new', d)];
		if (strict && Math.min(o.length, n.length) < 3) continue;
		const [a, b] = [o.map((r) => pieces(r, FIRST_MS / 2).length), n.map((r) => pieces(r).length)];
		const [c, e] = [o.map(filled), n.map(filled)];
		const more = median(b) - median(a);
		const late = median(e) - median(c);
		const limit = Math.max(LAST_MS, median(c) * LAST_SHARE);
		const most = (test: (i: number) => boolean) => n.filter((_, i) => test(i)).length * 5 >= n.length * 4;
		// Neither when the original itself does so now and then.
		const steps = median(a) > 0 && more >= 1 && most((i) => b[i]! > a[i]!) && seldom(a.filter((x) => x >= median(b)).length, a.length);
		const end = median(a) > 0 && median(b) > 0 && late > limit && most((i) => e[i]! - c[i]! > limit / 2) && seldom(c.filter((x) => x > median(e) - limit / 2).length, c.length);
		if ((steps || end) && (!slowest || Math.max(more, 0) * 1_000 + late > Math.max(slowest.more, 0) * 1_000 + slowest.late)) slowest = { delay: d, more: steps ? more : 0, late: end ? late : 0 };
	}
	if (slowest) {
		// The run nearest the middle, so the times told are of one run a person could see.
		const middle = (side: Side, apart: number) => [...of(side, slowest!.delay)].sort((x, y) => pieces(x, apart).length - pieces(y, apart).length || filled(x) - filled(y))[Math.floor((of(side, slowest!.delay).length - 1) / 2)]!;
		const told = (p: readonly Piece[], r: FeelRun) => `${p.length === 1 ? '1 step' : `${p.length} steps`} (${p.slice(0, 6).map((x) => `${Math.round(x.at)}`).join(', ')}${p.length > 6 ? ', ...' : ''} ms; the last thing at ${Math.round(filled(r))} ms)`;
		const [x, y] = [middle('old', FIRST_MS / 2), middle('new', FIRST_MS)];
		const [p, q] = [pieces(x, FIRST_MS / 2), pieces(y)];
		if (slowest.more) say('pieces', `fills in in ${told(q, y)}, the original in ${told(p, x)}; last comes ${q.at(-1)!.what}`, slowest.more * 50 + (worst ? 0 : slowest.late), k ? 'pieces after' : 'pieces');
		// A later end alone is told once, by the finished change where that is late already.
		else if (!worst) say('pieces', `its last content comes ${Math.round(slowest.late)} ms later than the original's: ${q.at(-1)!.what}`, slowest.late - WEIGHT.pieces!, k ? 'pieces after' : 'pieces');
	}
	const delay = worst?.delay ?? slowest?.delay ?? (waits.length ? delays.at(-1)! : delays[0]!);
	const pair = (which: 'first' | 'last'): readonly [number, number] => [Math.round(median(at('old', delay, which))), Math.round(median(at('new', delay, which)))];
	const [first, last] = [pair('first'), pair('last')];
	if (worst) sees.push({ kind: 'late', text: first[1] - first[0] > FIRST_MS ? `answers ${first[1] - first[0]} ms later than the original` : `is finished ${last[1] - last[0]} ms later than the original`, weight: worst.late });
	for (const [i, text] of waits.entries()) if (!i || !waits[0]!.startsWith('the first')) say('network', text);

	// Each layer's coming and going.
	for (const key of new Set(of('old').flatMap((r) => Object.keys(r.tracks ?? {})).filter((x) => x.startsWith('layer:')))) {
		const moves = (side: Side) => of(side).map((r) => layerMove(r.tracks?.[key] ?? [])).filter((m): m is LayerMove => Boolean(m));
		const [o, n] = [moves('old'), moves('new')];
		if (o.length < made.length || !n.length || o.some((m) => m.way !== o[0]!.way) || o.filter(animated).length * 5 < o.length * 4) continue;
		const same = n.filter((m) => m.way === o[0]!.way);
		const name = key.slice(6) === 'backdrop' ? 'the dimmed background' : `the ${key.slice(6)}`;
		const long = (m: LayerMove) => m.end - m.start;
		const span = median(o.map(long));
		if (often(same.filter((m) => m.steps < STEPS || long(m) < 30).length, same.length)) say('fade', `${name} ${o[0]!.way} at once; the original's takes ${Math.round(span)} ms to ${o[0]!.way === 'opens' ? 'come' : 'go'}`, 0, `fade ${o[0]!.way}`);
		else if (often(same.filter((m) => long(m) < span * 0.5 && span - long(m) > 50).length, same.length)) say('fade', `${name}'s ${o[0]!.way === 'opens' ? 'opening' : 'closing'} is cut short: ${Math.round(median(same.map(long)))} ms, the original's ${Math.round(span)} ms`, 0, `fade ${o[0]!.way}`);
		else if (!worst && often(same.filter((m) => m.start - median(o.map((x) => x.start)) > FIRST_MS).length, same.length)) say('fade', `${name} starts to ${o[0]!.way === 'opens' ? 'open' : 'close'} ${Math.round(median(same.map((m) => m.start)) - median(o.map((m) => m.start)))} ms later than the original's`, 0, `fade ${o[0]!.way}`);
	}

	const moves = Math.max(0, ...of('old').map(travels));
	const newOdd = of('new').map((r) => oddities(r, moves));
	for (const key of new Set(newOdd.flatMap((m) => [...m.keys()]))) {
		const hits = newOdd.filter((m) => m.has(key));
		if (only((r) => oddities(r, moves).has(key))) say(key, hits[Math.floor(hits.length / 2)]!.get(key)!);
	}
	// A page the original keeps and the port loads anew is one finding, not one for each part of it.
	if (only((r) => r.reloaded === true)) say('rebuilt', 'the whole page is loaded again; the original stays in the page', 180);
	else {
		const rebuilt = [...new Set(of('new').flatMap((r) => r.rebuilt ?? []))].filter((l) => often(of('new').filter((r) => r.rebuilt?.includes(l)).length) && of('old').filter((r) => r.kept?.includes(l)).length * 5 >= made.length * 4);
		if (rebuilt.length) say('rebuilt', `built again where the original keeps it: ${rebuilt.slice(0, 4).join(', ')}${rebuilt.length > 4 ? ` and ${rebuilt.length - 4} more` : ''}`, rebuilt.some((l) => l.startsWith('image')) ? 40 : 0);
	}
	const lost = (r: FeelRun) => r.focus === '';
	if (only(lost)) say('focus', `the keyboard's place is lost: focus ends on nothing, the original's on ${of('old')[0]!.focus}`);
	const ends = (side: Side) => new Set(of(side).map(openAtEnd));
	const [oldEnd, newEnd] = [ends('old'), ends('new')];
	if (oldEnd.size === 1 && only((r) => openAtEnd(r) !== [...oldEnd][0])) say('ends', `ends with ${[...newEnd].find((e) => !oldEnd.has(e)) || 'nothing'} open; the original with ${[...oldEnd][0] || 'nothing'}`);
	const typed = new Set(of('old').map((r) => r.value));
	if (step.label.startsWith('type') && typed.size === 1 && only((r) => !typed.has(r.value))) say('lost', `what was typed is not all there: "${of('new').find((r) => !typed.has(r.value))!.value ?? ''}", the original's "${[...typed][0] ?? ''}"`);
	const addresses = new Set(of('old').map((r) => r.url));
	if (addresses.size === 1 && only((r) => !addresses.has(r.url))) say('ends', `ends at ${of('new').find((r) => !addresses.has(r.url))!.url}; the original at ${[...addresses][0]}`);
	if (step.words) {
		// Said by the original in every run, so no time or drawn name is taken for a message.
		const said = newWords(of('old')[0]!).filter((w) => of('old').every((r) => newWords(r).includes(w)) && only((r) => !newWords(r).includes(w)));
		const gone = of('old').every((r) => noticesAtEnd(r).length > 0) && only((r) => !noticesAtEnd(r).length);
		if (gone) say('ends', 'the message is gone; the original still shows it');
		else if (said.length && !of('old').some((r) => noticesAtEnd(r).length)) say('ends', `does not say ${said.slice(0, 3).map((w) => `"${w}"`).join(', ')}; the original does`);
	}
	// Anything on the page before the press and gone after it, wherever it stands, that the original keeps. Another page is told by its address.
	if (addresses.size === 1 && !only((r) => !addresses.has(r.url))) {
		const kept = of('old').map((r) => new Set(r.whole?.kept.split(' ')));
		const gone = [...new Set(of('new').flatMap((r) => r.whole?.gone ?? []))].filter((x) => often(of('new').filter((r) => r.whole?.gone.includes(x)).length) && kept.filter((s) => s.has(hashOf(x))).length * 5 >= made.length * 4);
		const named = gone.map((x) => (x.startsWith('text:') ? `"${x.slice(5)}"` : x.startsWith('image:') ? pictured(x.slice(6)) : `the field "${x.slice(6)}"`));
		if (gone.length) say('gone', `gone from the page, and the original keeps it: ${named.slice(0, 4).join(', ')}${gone.length > 4 ? ` and ${gone.length - 4} more` : ''}`, Math.min(gone.length, 20) * 20);
	}
	const [oldTicks, newTicks] = [of('old').map(ticks), of('new').map(ticks)];
	if (oldTicks[0] !== undefined && new Set(oldTicks).size === 1 && !newTicks.includes(undefined) && only((r) => ticks(r) !== oldTicks[0])) {
		const n = newTicks.find((t) => t !== oldTicks[0])!;
		say('ends', `${n} more ${n === 1 ? 'box is' : 'boxes are'} ticked by it; the original ticks ${oldTicks[0]}`);
	}
	// Where the page is scrolled to in the end. After Back, only a port further from the place the person left than the original is worse.
	const rests = of('old').map((r) => r.scroll?.[2] ?? 0);
	const rest = median(rests);
	const left = step.label === 'go Back' ? median(made.map((r) => r.old[k - 1]?.scroll?.[0] ?? 0)) : rest;
	const off = (r: FeelRun) => Math.abs((r.scroll?.[2] ?? 0) - left);
	if (addresses.size === 1 && rests.every((y) => Math.abs(y - rest) <= 8) && only((r) => off(r) > Math.abs(rest - left) + 40 && addresses.has(r.url), () => false)) say('scrolls', `ends scrolled to ${Math.round(median(of('new').map((r) => r.scroll?.[2] ?? 0)))} px; the original to ${Math.round(rest)}`);
	if (!sees.length) return undefined;
	sees.sort((a, b) => b.weight - a.weight);
	const asked = waits.length || worst ? of('new', delay).find((r) => r.requests?.length)?.requests?.slice(0, 4).map(([ms, what]) => `${what} at ${Math.round(ms)} ms`) : undefined;
	const both = (p: readonly [number, number]) => p.some(Number.isFinite);
	return { control: scenario.control, step: k, repeat, sees: sees.map((s) => s.text), kinds: [...new Set(sees.map((s) => s.kind))], delay, ...(both(first) ? { first } : {}), ...(both(last) ? { last } : {}), ...(asked?.length ? { requests: asked } : {}), weight: Math.round(sees[0]!.weight + sees.slice(1).reduce((s, x) => s + x.weight / 4, 0)) };
}

/** How long a press may go unanswered before it is read as not answered. */
export const PATIENCE = 1_500;

// Here and not in hints.ts, which other stages' keys hold.
const UNUSABLE = 'The original has this control and a person can press it. On the new page it is missing, has another role or name, or something lies over it. Look at both pages, and add the control or give it the same role and name.';
const HINT = 'Used beside the original, this press feels worse on the new page. Late: answer the press before asking the server (close, mark or go first, then save or read), and have the next page fetched before it is pressed. No fade: keep the element in the page until its closing animation has ended. Flashing or built again: keep the element, or its key, across the change instead of drawing it anew, and give a picture the source it already had. The frames in report.html show both sides at the same moments.';

/** Used on the original in every run, and in none on the port: no such control there, or something lies over it. */
const unusable = (s: FeelScenario): boolean => s.runs.length > 0 && s.runs.every((r) => !r.old[0]?.failed && /^locator\./.test(r.new[0]?.failed ?? ''));

/** The controls of a page that only the original can use, one finding each; one for the page when they are at least half of it. */
function shutOut(row: FeelRow): { readonly names: ReadonlySet<string>; readonly findings: readonly FeelFinding[] } {
	// Read from the plain press: a press with another right after it also fails when only the second is missing.
	const plain = row.scenarios.filter((s) => !s.steps[0]?.fast);
	const shut = plain.filter(unusable);
	const names = new Set(shut.map((s) => s.control));
	const all = new Set(plain.map((s) => s.control)).size;
	const made = (s: FeelScenario, what: string, weight: number): FeelFinding => ({ control: s.control, step: 0, repeat: s.steps[0]!.label, sees: [what], kinds: ['unusable'], delay: s.runs[0]!.delay, weight });
	if (names.size > 2 && names.size * 2 >= all) return { names, findings: [{ ...made(shut[0]!, `${names.size} of the page's ${all} controls cannot be used; the original's can`, 5_000), control: 'the page', repeat: 'open the page' }] };
	const once = shut.filter((s, i) => shut.findIndex((o) => o.control === s.control) === i);
	return { names, findings: once.map((s) => made(s, 'cannot be used: no such control answers in 2.5 seconds; the original\'s does', 3_000)) };
}

export function judgeFeel(route: string, rows: readonly FeelRow[]): { failures: Failure[]; feel: FeelSummary } {
	const failures: { failure: Failure; weight: number }[] = [];
	const findings: FeelFinding[] = [];
	const notCompared: string[] = [];
	let presses = 0;
	for (const row of rows) {
		const shut = shutOut(row);
		for (const got of shut.findings) {
			findings.push(got);
			failures.push({ weight: got.weight, failure: { route, dimension: 'feel', viewport: row.viewport, check: got.repeat, expected: 'old: it can be used', actual: `new: ${got.sees.join('; ')}`, hint: UNUSABLE } });
		}
		for (const s of row.scenarios) {
			if (shut.names.has(s.control) && unusable(s)) continue;
			const mine: FeelFinding[] = [];
			for (const k of s.steps.keys()) {
				const got = judgeStep(s, k);
				if (typeof got === 'string') {
					notCompared.push(`${got} (${row.viewport})`);
					break;
				}
				presses++;
				if (got) mine.push(got);
			}
			const told: FeelFinding[] = [];
			for (const got of mine.sort((a, b) => b.weight - a.weight)) {
				const same = told.findIndex((f) => got.kinds.every((x) => f.kinds.includes(x)));
				if (same < 0) told.push(got);
				else told[same] = { ...told[same]!, also: [...(told[same]!.also ?? []), s.steps[got.step]!.label] };
			}
			for (const got of told) {
				findings.push(got);
				const when = (i: 0 | 1) => (got.first && Number.isFinite(got.first[i]) ? `first change ${got.first[i]} ms after it${got.last && Number.isFinite(got.last[i]) ? `, finished at ${got.last[i]} ms` : ''}` : 'no change seen');
				failures.push({
					weight: got.weight,
					failure: { route, dimension: 'feel', viewport: row.viewport, check: got.repeat, expected: `old: ${when(0)}`, actual: `new: ${got.sees.join('; ')} (${when(1)}; ${got.delay} ms added to each request)${got.also ? `; the same after: ${[...new Set(got.also)].join(', ')}` : ''}${got.requests ? `; asked for after the press: ${got.requests.join(', ')}` : ''}`, hint: HINT },
				});
			}
		}
	}
	return {
		failures: failures.sort((a, b) => b.weight - a.weight).map((f) => f.failure),
		feel: { controls: rows.reduce((n, r) => n + r.scenarios.length, 0), presses, runs: rows.reduce((n, r) => n + r.scenarios.reduce((m, s) => m + s.runs.length, 0), 0), findings: findings.sort((a, b) => b.weight - a.weight), notCompared, leftOut: [...new Set(rows.flatMap((r) => r.leftOut))] },
	};
}
