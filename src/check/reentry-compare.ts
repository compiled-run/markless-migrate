import { HINTS } from './hints.ts';
import type { Failure } from './types.ts';

/** At most this many roving-tabindex widgets a route, in page order. */
export const MAX_WIDGETS = 4;

/** A composite widget the original renders that is one tab stop with keys moving inside it. */
export interface ReentryWidget {
	readonly role: string;
	readonly name: string;
	/** Its place among the widgets of the same role and name, in page order. */
	readonly nth: number;
	/** Its place among the route's widgets of its role, for a port that names it otherwise. */
	readonly ordinal: number;
	readonly how: 'roving tabindex' | 'aria-activedescendant';
	/** The arrow of its orientation. */
	readonly arrow: string;
}

/** Where focus is: the focused element's role and accessible name, and the widget or landmark it sits in. */
export interface FocusAt {
	readonly at: string;
	readonly place: string;
}

/** One run on a fresh page: focus on the widget's tab stop, then `key`, Shift+Tab and Tab, focus read after each. */
export interface ReentryRun {
	readonly start?: FocusAt;
	readonly key?: FocusAt;
	readonly out?: FocusAt;
	readonly back?: FocusAt;
	/** The key moved focus or changed what the widget shows. */
	readonly answered: boolean;
	readonly failed?: string;
}

export interface ReentryRow {
	readonly widgets: readonly ReentryWidget[];
	/** One per widget and key: one old run where the old page does not answer the key, else two old runs and the new one. */
	readonly runs: readonly { readonly widget: ReentryWidget; readonly key: string; readonly olds: readonly ReentryRun[]; readonly next?: ReentryRun }[];
}

export interface ReentrySummary {
	readonly widgets: number;
	readonly runs: number;
	readonly compared: number;
	readonly differs: number;
	readonly notCompared: readonly string[];
}

export const describeWidget = (w: ReentryWidget) => `${w.role}${w.name ? ` "${w.name}"` : ''}${w.nth ? ` (number ${w.nth + 1})` : ''}`;
const show = (f: FocusAt | undefined) => (f ? `${f.at} (${f.place})` : 'not read');
const same = (a: FocusAt | undefined, b: FocusAt | undefined) => Boolean(a && b && a.at === b.at && a.place === b.place);
const ends = (r: ReentryRun) => `after Shift+Tab, focus on ${show(r.out)}; after Tab, on ${show(r.back)}`;

export function judgeReentry(route: string, row: ReentryRow): { failures: Failure[]; reentry: ReentrySummary } {
	const failures: Failure[] = [];
	const notCompared: string[] = [];
	let compared = 0;
	for (const { widget, key, olds, next } of row.runs) {
		const what = `${key}, Shift+Tab and Tab from the tab stop of ${describeWidget(widget)}`;
		const [a, b] = olds;
		if (a?.failed) {
			notCompared.push(`${what}: the old page could not be driven: ${a.failed}`);
			continue;
		}
		if (!a?.answered) {
			notCompared.push(`${what}: the old page does not answer ${key}`);
			continue;
		}
		if (!b || b.failed) {
			notCompared.push(`${what}: the old page could not be driven twice: ${b?.failed ?? 'run once'}`);
			continue;
		}
		if (!same(a.key, b.key) || !same(a.out, b.out) || !same(a.back, b.back)) {
			notCompared.push(`${what}: two old runs end differently`);
			continue;
		}
		compared++;
		const base = { route, dimension: 'a11y' as const, check: `focus leaving and re-entering ${describeWidget(widget)} after ${key}`, expected: `old: ${ends(a)}`, hint: HINTS.tabReentry };
		if (!next || next.failed) failures.push({ ...base, actual: `new: it could not be driven: ${next?.failed ?? 'not run'}` });
		else if (!same(a.out, next.out) || !same(a.back, next.back)) failures.push({ ...base, actual: `new: ${ends(next)}` });
	}
	return { failures, reentry: { widgets: row.widgets.length, runs: row.runs.length, compared, differs: failures.length, notCompared } };
}
