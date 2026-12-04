import { HINTS } from './hints.ts';
import { describeTarget } from './journeys-compare.ts';
import type { Target } from './journeys.ts';
import type { Failure } from './types.ts';

export const MAX_OPENERS = 4;
export const MAX_ITEMS = 6;

export type Copies = Readonly<Record<string, number>>;

export interface Press {
	readonly item: Target;
	readonly answered: boolean;
	readonly effect: string;
	readonly failed?: string;
}

export interface Opened {
	readonly opener: Target;
	readonly failed?: string;
	readonly copies: Copies;
	readonly items: readonly Target[];
	readonly presses: readonly Press[];
}

export interface MenusSide {
	readonly atLoad: Copies;
	readonly opened: readonly Opened[];
}

export interface MenusViewport {
	readonly viewport: string;
	readonly input: 'touch' | 'mouse';
	readonly found: number;
	readonly old: MenusSide;
	readonly new: MenusSide;
	readonly skipped: number;
}

export interface MenusRow {
	readonly viewports: readonly MenusViewport[];
}

export type MenusSummary = readonly { readonly viewport: string; readonly input: 'touch' | 'mouse'; readonly openers: number; readonly opened: number; readonly pressed: number; readonly skipped: number }[];

const extra = (old: Copies, next: Copies) =>
	Object.entries(next)
		.filter(([key, n]) => n > (old[key] ?? 1))
		.map(([key, n]) => `${key} (${n} copies, the original shows ${old[key] ?? 1})`);

export function judgeMenus(route: string, row: MenusRow): { failures: Failure[]; menus: MenusSummary } {
	const failures: Failure[] = [];
	const menus: MenusSummary = row.viewports.map((v) => ({ viewport: v.viewport, input: v.input, openers: v.found, opened: v.old.opened.length, pressed: v.old.opened.reduce((n, o) => n + o.presses.length, 0), skipped: v.skipped }));
	for (const v of row.viewports) {
		const base = { route, dimension: 'behaviour' as const, viewport: v.viewport };
		const verb = v.input === 'touch' ? 'tap' : 'click';
		const atLoad = extra(v.old.atLoad, v.new.atLoad);
		if (atLoad.length) failures.push({ ...base, check: `visible copies at load at ${v.viewport}`, expected: 'old: each shown once', actual: `new shows ${atLoad.slice(0, 8).join(', ')}`, hint: HINTS.copies });
		for (const o of v.old.opened) {
			if (o.failed) continue;
			const n = v.new.opened.find((x) => describeTarget(x.opener) === describeTarget(o.opener));
			const check = `${verb} ${describeTarget(o.opener)} at ${v.viewport}`;
			if (!n || n.failed) {
				failures.push({ ...base, check, expected: `old: opens ${o.items.length} item${o.items.length === 1 ? '' : 's'}`, actual: `new: ${n?.failed ?? 'not opened'}`, hint: HINTS.copies });
				continue;
			}
			const copies = extra(o.copies, n.copies);
			if (copies.length) failures.push({ ...base, check: `${check}: visible copies`, expected: 'old: what it opens is shown once', actual: `new shows ${copies.slice(0, 8).join(', ')}`, hint: HINTS.copies });
			for (const p of o.presses) {
				if (!p.answered || p.failed) continue;
				const q = n.presses.find((x) => describeTarget(x.item) === describeTarget(p.item));
				if (q && q.answered && !q.failed) continue;
				failures.push({ ...base, check: `${check}, then ${verb} ${describeTarget(p.item)}`, expected: `old: ${p.effect}`, actual: `new: ${!q ? `${describeTarget(p.item)} is not in what it opens` : q.failed ? `it could not be pressed: ${q.failed}` : `nothing happens: ${q.effect}`}`, hint: HINTS.deadItem });
			}
		}
	}
	return { failures, menus };
}
