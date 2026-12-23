/**
 * `drawn` is set on a matcher whose OLD loads held a value the page drew at random (see `drawnPlaces`): from a value the
 * matcher accepts, it reads what stands at each such place that is long enough to tell a draw from a constant.
 */
export type Matcher = { readonly source: string; readonly test: (value: string) => boolean; readonly noisy: boolean; readonly drawn?: (value: string) => readonly string[] | undefined };

const TOKEN = /\d+|\p{L}+|\s+|./gu;
// A word as a value drawn at random is written (a nanoid, a UUID, a hex id): letters, digits, `_` and `-`; anything else stands alone.
const WORD = /[\p{L}\p{N}_-]+|[^\p{L}\p{N}_-]/gu;
const isWord = (token: string) => /^[\p{L}\p{N}_-]+$/u.test(token);
/** A drawn value shorter than this can come out the same under two seeds by chance: it is held to its shape alone, not to differing. */
export const DRAWN_MIN_VARIES = 4;
// The token a drawn value's place takes in every load's token list, followed by its number: TOKEN never yields it, so no page text matches it.
const SLOT = '\u0000';
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function exact(value: string): Matcher {
	return { source: value, test: (other) => other === value, noisy: false };
}

export function anything(source: string): Matcher {
	return { source, test: () => true, noisy: true };
}

function charClass(char: string): string {
	if (/\d/.test(char)) return '\\d';
	if (/\p{L}/u.test(char)) return '\\p{L}';
	if (/\s/.test(char)) return '\\s';
	return char.replace(/[\\\]\[^-]/g, '\\$&');
}

// Characters a varying stretch may hold: only the classes the OLD loads showed there, so digits stay digits.
function gapPattern(gaps: readonly string[]): string {
	const classes = classesOf(gaps);
	if (!classes) return '';
	return `[${classes}]${gaps.some((gap) => gap === '') ? '*' : '+'}`;
}

function classesOf(values: readonly string[]): string {
	const classes = new Set<string>();
	for (const value of values) for (const char of value) classes.add(charClass(char));
	return [...classes].sort().join('');
}

/**
 * The characters a drawn value may hold: the classes its draws showed. Draws mixing letters and digits are an id's alphabet,
 * which also holds `_` and `-` (a nanoid, URL-safe base64, a UUID): two or three draws often happen to miss those two, and the
 * port's own draw holding one would be no difference.
 */
function drawnClasses(values: readonly string[]): string {
	return classesOf(isId(values) ? [...values, '_-'] : values);
}

// Values that mix letters and digits and hold nothing but letters, digits, `_` and `-`: an id's alphabet.
function isId(values: readonly string[]): boolean {
	const chars = values.flatMap((value) => [...value]);
	return chars.some((c) => /\d/.test(c)) && chars.some((c) => /\p{L}/u.test(c)) && chars.every((c) => /^[\d\p{L}_-]$/u.test(c));
}

// Values of letters alone: words picked from a list, whose lengths vary from pick to pick.
const isPick = (values: readonly string[]) => values.every((value) => /^\p{L}+$/u.test(value));

interface Drawn {
	/** Each load's tokens, a drawn value's place one SLOT token. */
	readonly tokens: readonly (readonly string[])[];
	/** Each load's value at each place, by the place's number. */
	readonly values: readonly (readonly string[])[];
	/** By the place's number: true where the value differs in every load (an id no seed made), false where it was drawn. */
	readonly noise: readonly boolean[];
}

/**
 * Values the page drew at random. The second OLD load runs with another seed than the others (freeze.ts `drawnSeed`): a word
 * that differs between the first two loads, alone between words they share, and that every other load holds exactly as the
 * first did, came from the seed, not from the server or the clock. Without a third load the two cannot be told apart.
 * A word that sits alike but differs in every load, whose values are an id's alphabet (`isId`), is a random id the seed did
 * not make (a key from the platform's crypto, a value drawn at another point of the stream): it is a place too, as noise.
 * Of two loads alone (a journey that arrives from another page has no third), only a long id says so by itself (`isLongId`).
 */
// The still clock's start (freeze.ts) for the run being checked, when its pages load frozen.
let clockStart: number | undefined;
/** The run's frozen instant, or undefined when its pages load unfrozen: what the pages read from Date.now from then on is the clock's. */
export function stillClock(time: number | undefined): void {
	clockStart = time;
}
// How far a page's still clock moves in a check: it moves only as timers fire, never a day.
const CLOCK_SPAN_MS = 24 * 60 * 60 * 1000;
/**
 * Values that read as the still clock: whole milliseconds since the epoch from the frozen instant on. A save stamped when a timer
 * fired can read later in one load because another timer fired first on a busy machine; the seed did not draw it.
 */
const clockReadings = (values: readonly string[]) => clockStart !== undefined && values.every((v) => /^\d+$/.test(v) && Number(v) >= clockStart! && Number(v) <= clockStart! + CLOCK_SPAN_MS);

const LONG_ID = 16;
// Two values no page writes by hand: each long and mixing letters and digits, and alike in at most a quarter of their places.
function isLongId(a: string, b: string): boolean {
	const alike = [...a].filter((c, i) => c === b[i]).length;
	return Math.min(a.length, b.length) >= LONG_ID && isId([a]) && isId([b]) && alike <= Math.min(a.length, b.length) / 4;
}

function drawnPlaces(a: string, others: readonly string[]): Drawn | undefined {
	if (!others.length) return undefined;
	const words = (value: string): string[] => value.match(WORD) ?? [];
	const ca = words(a);
	const cb = words(others[0]!);
	const cs = others.slice(1).map(words);
	const places = swaps(ca, cb);
	const maps = cs.map((c) => tokenMap(ca, c));
	const swapped = cs.map((c) => swaps(ca, c));
	const kept: { at: number[]; noise: boolean }[] = [];
	for (const [i, j] of places) {
		if (!cs.length) {
			if (isLongId(ca[i]!, cb[j]!)) kept.push({ at: [i, j], noise: true });
		} else if (maps.every((map) => map[i] !== undefined)) {
			const at = [i, j, ...maps.map((map) => map[i]!)];
			if (!clockReadings([ca, cb, ...cs].map((c, k) => c[at[k]!]!))) kept.push({ at, noise: false });
		}
		else if (swapped.every((swap) => swap.has(i))) {
			const at = [i, j, ...swapped.map((swap) => swap.get(i)!)];
			if (isId([ca, cb, ...cs].map((c, k) => c[at[k]!]!))) kept.push({ at, noise: true });
		}
	}
	if (!kept.length) return undefined;
	const coarse = [ca, cb, ...cs];
	const at = coarse.map((_, k) => new Map(kept.map((p, n) => [p.at[k]!, n])));
	const tokens = coarse.map((c, k) => c.flatMap((t, idx) => (at[k]!.has(idx) ? [`${SLOT}${at[k]!.get(idx)}`] : (t.match(TOKEN) ?? []))));
	const values = coarse.map((c, k) => {
		const out: string[] = [];
		for (const [idx, n] of at[k]!) out[n] = c[idx]!;
		return out;
	});
	return { tokens, values, noise: kept.map((p) => p.noise) };
}

// Words of a that b writes otherwise, each alone between words both share: a's index to b's.
function swaps(a: readonly string[], b: readonly string[]): Map<number, number> {
	const out = new Map<number, number>();
	let prevA = -1;
	let prevB = -1;
	for (const [i, j] of [...align(a, b, (x, y) => (x === y ? 1 : 0)), [a.length, b.length] as [number, number]]) {
		if (i - prevA === 2 && j - prevB === 2 && isWord(a[i - 1]!) && isWord(b[j - 1]!) && a[i - 1] !== b[j - 1]) out.set(i - 1, j - 1);
		prevA = i;
		prevB = j;
	}
	return out;
}

/** The port wrote the same value with both seeds where the original draws a new one: a constant standing in for a draw. */
export function sameDraw(matcher: Matcher, first: string, second: string): boolean {
	const a = matcher.drawn?.(first);
	const b = matcher.drawn?.(second);
	return Boolean(a && b && a.some((value, i) => value === b[i]));
}

/** OLD loads (the second one with the drawn seed) that hold a value drawn at random long enough to tell from a constant: the port is then loaded with the drawn seed too. */
export const drawsAtRandom = (a: readonly string[], ...others: readonly (readonly string[])[]) => others.length >= 2 && lineTemplates(a, ...others).some((m) => m.drawn);

/**
 * The OLD loads after the first whose pixels and styles count as noise. A load with the drawn seed draws its randomness from
 * another seed: where a later load with the shared seed exists, that one stands for it, so a canvas or a colour the page draws
 * at random is not masked; alone, it is kept (a second load is only alone when it matched the first). Loads that all share the
 * seed (the original's dataset, produced without the drawn seed) all count.
 */
export function pixelNoiseLoads<T extends { readonly drawnSeed?: true }>(olds: readonly T[]): readonly T[] {
	const later = olds.slice(1);
	const shared = later.filter((o) => !o.drawnSeed);
	return shared.length ? shared : later;
}

// Index in b that each token of a pairs with, by longest common subsequence.
function tokenMap(a: readonly string[], b: readonly string[]): (number | undefined)[] {
	const map = align(a, b, (x, y) => (x === y ? 1 : 0));
	const out: (number | undefined)[] = new Array(a.length).fill(undefined);
	for (const [i, j] of map) out[i] = j;
	return out;
}

// A line that differed between OLD loads may vary only where they differed, and only within the character classes seen there.
// A value the page drew at random (drawnPlaces) is held to its shape: the same place in the line, the character classes and
// the lengths the OLD loads drew there (a word of letters alone, picked from a list, at any length). An id word that differs
// in every load is held to its place and alphabet at any length, with no length bound and nothing read as drawn.
export function template(a: string, ...others: string[]): Matcher {
	if (others.every((other) => other === a)) return exact(a);
	const drawn = drawnPlaces(a, others);
	const [ta, ...tos] = drawn?.tokens ?? [a.match(TOKEN) ?? [], ...others.map((other) => other.match(TOKEN) ?? [])];
	const slot = (t: string) => (t.length > 1 && t[0] === SLOT ? Number(t.slice(1)) : undefined);
	const text = (k: number, tokens: readonly string[]) => tokens.map((t) => (slot(t) === undefined ? t : drawn!.values[k]![slot(t)!]!)).join('');
	const maps = tos.map((to) => tokenMap(ta!, to));
	let pattern = '';
	const groups: number[] = [];
	let prevA = -1;
	let prevO = tos.map(() => -1);
	const flush = (endA: number, endO: readonly number[]) => {
		const gaps = [text(0, ta!.slice(prevA + 1, endA)), ...tos.map((to, k) => text(k + 1, to.slice(prevO[k]! + 1, endO[k])))];
		if (gaps.every((gap) => gap === gaps[0]) && gaps[0] === '') return;
		pattern += gapPattern(gaps);
	};
	for (let i = 0; i < ta!.length; i++) {
		const at = maps.map((map) => map[i]);
		if (at.some((j, k) => j === undefined || j <= prevO[k]!)) continue;
		flush(i, at as number[]);
		const n = slot(ta![i]!);
		if (n === undefined) pattern += escape(ta![i]!);
		else {
			const seen = drawn!.values.map((v) => v[n]!);
			const lengths = seen.map((v) => [...v].length);
			if (drawn!.noise[n]) pattern += `[${drawnClasses(seen)}]+`;
			else {
				pattern += `([${drawnClasses(seen)}]${isPick(seen) ? '+' : `{${Math.min(...lengths)},${Math.max(...lengths)}}`})`;
				groups.push(Math.min(...lengths));
			}
		}
		prevA = i;
		prevO = at as number[];
	}
	flush(ta!.length, tos.map((to) => to.length));
	const regex = new RegExp(`^${pattern}$`, 'su');
	const long = groups.flatMap((shortest, g) => (shortest >= DRAWN_MIN_VARIES ? [g + 1] : []));
	const read = (value: string) => {
		const m = regex.exec(value);
		return m ? long.map((g) => m[g]!) : undefined;
	};
	return { source: a, test: (other) => regex.test(other), noisy: true, ...(long.length ? { drawn: read } : {}) };
}

// Highest-scoring alignment: score(x, y) is 0 for no match, higher for a match worth more.
function align<A, B>(a: readonly A[], b: readonly B[], score: (x: A, y: B) => number): [number, number][] {
	const cols = b.length + 1;
	const table = new Uint32Array((a.length + 1) * cols);
	for (let i = a.length - 1; i >= 0; i--) {
		for (let j = b.length - 1; j >= 0; j--) {
			const s = score(a[i]!, b[j]!);
			table[i * cols + j] = Math.max(s ? table[(i + 1) * cols + j + 1]! + s : 0, table[(i + 1) * cols + j]!, table[i * cols + j + 1]!);
		}
	}
	const pairs: [number, number][] = [];
	let i = 0;
	let j = 0;
	while (i < a.length && j < b.length) {
		const s = score(a[i]!, b[j]!);
		if (s && table[i * cols + j] === table[(i + 1) * cols + j + 1]! + s) pairs.push([i++, j++]);
		else if (table[(i + 1) * cols + j]! >= table[i * cols + j + 1]!) i++;
		else j++;
	}
	return pairs;
}

export interface LineMatcher extends Matcher {
	readonly optional: boolean;
}

// Lines are aligned against the first OLD load; a line some OLD load lacked, or only some had, is optional.
export function lineTemplates(a: readonly string[], ...others: readonly (readonly string[])[]): LineMatcher[] {
	const counterparts = others.map(() => new Map<number, string>());
	const extras = new Map<number, string[]>();
	others.forEach((b, k) => {
		let ia = 0;
		let ib = 0;
		const flushGap = (endA: number, endB: number) => {
			for (let t = 0; t < Math.max(endA - ia, endB - ib); t++) {
				if (ia + t < endA && ib + t < endB) counterparts[k]!.set(ia + t, b[ib + t]!);
				else if (ib + t < endB) extras.set(endA - 1, [...(extras.get(endA - 1) ?? []), b[ib + t]!]);
			}
		};
		for (const [pa, pb] of align(a, b, (x, y) => (x === y ? 1 : 0))) {
			flushGap(pa, pb);
			counterparts[k]!.set(pa, b[pb]!);
			ia = pa + 1;
			ib = pb + 1;
		}
		flushGap(a.length, b.length);
	});
	const out: LineMatcher[] = [];
	const pushExtras = (after: number) => {
		for (const line of extras.get(after) ?? []) out.push({ ...anything(line), optional: true });
	};
	pushExtras(-1);
	a.forEach((line, i) => {
		const seen = counterparts.map((m) => m.get(i));
		if (seen.every((x) => x !== undefined)) out.push({ ...template(line, ...seen), optional: false });
		else out.push({ ...anything(line), optional: true });
		pushExtras(i);
	});
	return out;
}

export interface LineDiff {
	readonly missing: readonly string[];
	readonly unexpected: readonly string[];
	readonly changed: readonly { expected: string; actual: string }[];
	/** Where each line sits: its index in the expected and actual lists, in the same order as the lists above. */
	readonly at?: { readonly missing: readonly number[]; readonly unexpected: readonly number[]; readonly changed: readonly { expected: number; actual: number }[] };
}

/**
 * `again`: the port's lines with the drawn seed. A line holding a value the original draws anew with each seed, that the
 * port writes the same with both, is changed: a constant standing in for a draw.
 */
export function diffLines(expected: readonly LineMatcher[], actual: readonly string[], again?: readonly string[]): LineDiff {
	const score = (m: LineMatcher, line: string) => (!m.test(line) ? 0 : m.optional ? 1 : 2);
	const matched = align(expected, actual, score);
	const second = again && expected.some((m) => m.drawn) ? new Map(align(expected, again, score)) : undefined;
	const fixed = second ? matched.filter(([pi, pj]) => second.has(pi) && sameDraw(expected[pi]!, actual[pj]!, again![second.get(pi)!]!)) : [];
	const pairs = fixed.length ? matched.filter((pair) => !fixed.includes(pair)) : matched;
	const missing: string[] = [];
	const unexpected: string[] = [];
	const changed: { expected: string; actual: string }[] = [];
	const at = { missing: [] as number[], unexpected: [] as number[], changed: [] as { expected: number; actual: number }[] };
	let i = 0;
	let j = 0;
	const flush = (endI: number, endJ: number) => {
		const goneAt = expected.slice(i, endI).flatMap((m, k) => (m.optional ? [] : [i + k]));
		const gone = goneAt.map((k) => expected[k]!.source);
		const added = actual.slice(j, endJ);
		const n = Math.min(gone.length, added.length);
		for (let k = 0; k < n; k++) {
			changed.push({ expected: gone[k]!, actual: added[k]! });
			at.changed.push({ expected: goneAt[k]!, actual: j + k });
		}
		missing.push(...gone.slice(n));
		at.missing.push(...goneAt.slice(n));
		unexpected.push(...added.slice(n));
		at.unexpected.push(...added.slice(n).map((_, k) => j + n + k));
	};
	for (const [pi, pj] of pairs) {
		flush(pi, pj);
		i = pi + 1;
		j = pj + 1;
	}
	flush(expected.length, actual.length);
	return { missing, unexpected, changed, at };
}

export function fieldTemplates(a: Readonly<Record<string, string>>, ...others: readonly Readonly<Record<string, string>>[]): Map<string, LineMatcher> {
	const out = new Map<string, LineMatcher>();
	for (const [key, value] of Object.entries(a)) {
		const seen = others.map((b) => b[key]);
		out.set(key, seen.every((x) => x !== undefined) ? { ...template(value, ...seen), optional: false } : { ...anything(value), optional: true });
	}
	for (const b of others) for (const key of Object.keys(b)) if (!out.has(key)) out.set(key, { ...anything(b[key]!), optional: true });
	return out;
}

export interface FieldDiff {
	readonly key: string;
	readonly expected: string | undefined;
	readonly actual: string | undefined;
}

/** `again`: the port's fields with the drawn seed; a value the original draws anew that the port writes the same with both seeds differs (see diffLines). */
export function diffFields(expected: Map<string, LineMatcher>, actual: Readonly<Record<string, string>>, again?: Readonly<Record<string, string>>): FieldDiff[] {
	const diffs: FieldDiff[] = [];
	for (const [key, matcher] of expected) {
		const value = actual[key];
		const second = again?.[key];
		if (value === undefined) {
			if (!matcher.optional) diffs.push({ key, expected: matcher.source, actual: undefined });
		} else if (!matcher.test(value) || (second !== undefined && sameDraw(matcher, value, second))) diffs.push({ key, expected: matcher.source, actual: value });
	}
	for (const [key, value] of Object.entries(actual)) if (!expected.has(key)) diffs.push({ key, expected: undefined, actual: value });
	return diffs;
}
