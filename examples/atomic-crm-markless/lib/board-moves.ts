// The board's columns with what was done to them and is not loaded yet laid over: cards moved, and cards whose deal was edited.
import type { DealCard, DealColumn } from './deals.ts';
import { compactMoney } from './deals.ts';

export interface Move {
	readonly deal: number;
	readonly from: string;
	readonly to: string;
	/** The deal whose place it takes; none: after the last. */
	readonly at: number | null;
}

export function asMoved(columns: readonly DealColumn[], moves: readonly Move[], changed: Readonly<Record<number, Partial<DealCard>>>, currency: string): DealColumn[] {
	if (!moves.length && !Object.keys(changed).length) return [...columns];
	const lists = new Map(columns.map((column) => [column.stage, column.deals.map((deal) => ({ ...deal, ...changed[deal.id] }))]));
	for (const { deal, to, at } of moves) {
		const from = [...lists.values()].find((list) => list.some((card) => card.id === deal));
		const into = lists.get(to);
		if (!from || !into) continue;
		// The place of `at` counts with the card itself still in its list, as the original's does.
		const place = at === null ? -1 : into.findIndex((one) => one.id === at);
		const [card] = from.splice(from.findIndex((one) => one.id === deal), 1);
		into.splice(place < 0 ? into.length : place, 0, card!);
	}
	return columns.map((column) => {
		const deals = lists.get(column.stage)!;
		return { ...column, deals, total: compactMoney(deals.reduce((sum, deal) => sum + deal.value, 0), currency) };
	});
}
