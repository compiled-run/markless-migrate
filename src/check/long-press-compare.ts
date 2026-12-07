// A finger held on what the original opens on a right click, judged: no browser here.
import { HINTS } from './hints.ts';
import { describeTarget } from './journeys-compare.ts';
import type { Target } from './journeys.ts';
import type { Failure } from './types.ts';

/** At most this many elements a route's original answers a right click on are held on a phone. */
export const MAX_HELD = 4;
/** At most this many elements that take the right click event are right-clicked on the original to see whether they open something. */
export const MAX_TRIED = 6;
/** How long the finger stays down: longer than the libraries' own timers (Radix 700 ms, Base UI 500 ms). */
export const HOLD_MS = 800;

/** What one right click or one held finger opened: the layers newly shown and the named items in them. */
export interface Held {
	readonly layers: number;
	readonly items: readonly { readonly role: string; readonly name: string }[];
	readonly failed?: string;
}

export interface LongPressRow {
	/** The phone the finger is held on. */
	readonly viewport: string;
	/** Elements of the original that take the right click event (cancel it) at a desktop width. */
	readonly found: number;
	/** Each element that opens something on a right click on the original: held on a fresh page of each side; OLD held again when the first hold and NEW differ. */
	readonly held: readonly { readonly target: Target; readonly rightClick: Held; readonly olds: readonly Held[]; readonly next?: Held }[];
}

export interface LongPressSummary {
	readonly found: number;
	readonly held: number;
	readonly compared: number;
	readonly differs: number;
	readonly notCompared: readonly string[];
}

const answered = (h: Held) => !h.failed && (h.layers > 0 || h.items.length > 0);
const key = (i: { role: string; name: string }) => `${i.role} "${i.name}"`;
const opens = (h: Held) => (h.items.length ? `opens ${h.items.slice(0, 4).map(key).join(', ')}${h.items.length > 4 ? ` and ${h.items.length - 4} more` : ''}` : `opens ${h.layers} layer${h.layers === 1 ? '' : 's'}`);

export function judgeLongPress(route: string, row: LongPressRow): { failures: Failure[]; longPress: LongPressSummary } {
	const failures: Failure[] = [];
	const notCompared: string[] = [];
	let compared = 0;
	for (const { target, olds, next } of row.held) {
		const what = describeTarget(target);
		const [a, b] = olds;
		if (!a || a.failed) {
			notCompared.push(`${what}: the old page could not be held: ${a?.failed ?? 'not run'}`);
			continue;
		}
		if (!answered(a)) {
			notCompared.push(`${what}: the old page opens it on a right click but not when a finger is held on it`);
			continue;
		}
		if (b && !answered(b)) {
			notCompared.push(`${what}: the old page opened something on one of two holds only`);
			continue;
		}
		compared++;
		// What both old holds opened is what the port must open.
		const wanted = a.items.filter((i) => !b || b.items.some((x) => key(x) === key(i)));
		const base = { route, dimension: 'behaviour' as const, viewport: row.viewport, check: `hold a finger on ${what} at ${row.viewport}`, expected: `old: ${opens(a)}`, hint: HINTS.longPress };
		if (!next || next.failed) {
			failures.push({ ...base, actual: `new: it could not be held: ${next?.failed ?? 'not run'}` });
			continue;
		}
		if (!answered(next)) {
			failures.push({ ...base, actual: 'new: nothing opens' });
			continue;
		}
		const missing = wanted.filter((i) => !next.items.some((x) => key(x) === key(i)));
		if (missing.length) failures.push({ ...base, actual: `new: ${opens(next)}, without ${missing.slice(0, 4).map(key).join(', ')}` });
	}
	return { failures, longPress: { found: row.found, held: row.held.length, compared, differs: failures.length, notCompared } };
}
