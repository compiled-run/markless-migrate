// The original's Journey.tsx, without its drawing: the columns of a journey, and which nodes and lines the pressed node
// (its paths are "selected") and the one under the pointer ("active" among them) light up.
import { longNumber } from './numbers.ts';

export type Path = { readonly items: readonly (string | null)[]; readonly count: number };
export type Picked = { readonly name: string; readonly at: number } | null;
export type Line = { readonly key: string; readonly look: string; readonly style: string; readonly middle: string };
export type Node = {
	readonly key: string;
	readonly name: string;
	readonly isPage: boolean;
	readonly look: string;
	readonly picked: boolean;
	readonly count: string;
	readonly title: number;
	/** Dropped and gone on, in percent; -1 where there is nothing to say. */ readonly left: number;
	readonly lines: readonly Line[];
};
export type Column = {
	readonly key: number;
	readonly shown: boolean;
	readonly visitors: string;
	readonly title: number;
	readonly nodes: readonly Node[];
};

const HEIGHT = 60;
const GAP = 10;
const WIDTH = 3;
const MOST = 7;

export function journeyColumns(paths: readonly Path[], steps: number, chosen: Picked, over: Picked): Column[] {
	const through = (one: Picked) => (one ? paths.filter(({ items }) => items[one.at] === one.name) : []);
	const chosenPaths = through(chosen);
	const overPaths = through(over);
	let before: { name: string; selected: boolean; active: boolean }[] | undefined;
	let visitorsBefore = 0;
	return Array.from({ length: MOST }, (_, at): Column => {
		const totals = new Map<string, number>();
		if (at < steps)
			for (const { items, count } of paths)
				if (items[at]) totals.set(items[at], (totals.get(items[at]) ?? 0) + count);
		const names = [...totals].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
		const nodes = names.map(([name, total], row) => {
			const selected = chosenPaths.some(({ items }) => items[at] === name);
			const active = selected && overPaths.some(({ items }) => items[at] === name);
			let chosenCount = before ? 0 : total;
			let activeCount = chosenCount;
			const lines = (before ?? []).flatMap((from, fromRow): Line[] => {
				const count = chosenPaths.reduce(
					(sum, { items, count }) => (items[at - 1] === from.name && items[at] === name ? sum + count : sum),
					0,
				);
				if (!selected || !from.selected || !count) return [];
				chosenCount += count;
				if (from.active) activeCount += count;
				const apart = Math.abs(row - fromRow);
				const lit = active && overPaths.some(({ items }) => items[at] === name && items[at - 1] === from.name);
				return [
					{
						key: String(fromRow),
						look: `${fromRow < row ? 'up' : fromRow > row ? 'down' : 'flat'}${lit ? ' active' : ''}`,
						style: `height:${(apart + 1) * (HEIGHT + GAP) - GAP}px`,
						middle: `height:${(apart - 1) * (HEIGHT + GAP) + GAP + WIDTH}px`,
					},
				];
			});
			return { name, total, selected, active, chosenCount, activeCount, lines };
		});
		const visitors = nodes.reduce(
			(sum, { selected, active, total, chosenCount, activeCount }) =>
				sum + (!chosen ? total : over ? (active ? activeCount : 0) : selected ? chosenCount : 0),
			0,
		);
		const column: Column = {
			key: at,
			shown: at < steps,
			visitors: longNumber(visitors),
			title: visitors,
			nodes: nodes.map(({ name, total, selected, active, chosenCount, activeCount, lines }) => {
				const count = selected ? (active ? activeCount : chosenCount) : total;
				return {
					key: name,
					name,
					isPage: name.startsWith('/'),
					picked: selected,
					look: `${selected ? 'selected' : ''}${active ? ' active' : ''}`,
					count: longNumber(count),
					title: count,
					left: at === 0 || (chosen && !selected) ? -1 : Math.round((count / visitorsBefore) * 100),
					lines,
				};
			}),
		};
		before = nodes;
		visitorsBefore = visitors;
		return column;
	});
}
