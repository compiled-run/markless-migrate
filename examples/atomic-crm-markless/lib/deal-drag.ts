// Dragging a deal card on the board (acrm/deals/DealListContent.tsx over @hello-pangea/dnd): a card follows the pointer
// once it moved 5 px, the column under the pointer is marked (`bg-muted`, as `isDraggingOver`), and dropping sends
// `dealmove` {deal, from, to (stages), at (the deal whose place it takes)} from the board; a press that did not move stays a click.
// `updateDealStage` writes the move as the original does: one update a deal whose index shifts, then the moved deal.
import { getList, update } from './data.ts';

interface Spot {
	stage: string;
	index: number;
}

export const dragDeals = (board: HTMLElement) => {
	let start: { x: number; y: number; card: HTMLElement; from: Spot } | null = null;
	let ghost: HTMLElement | null = null;
	let over: HTMLElement | null = null;
	let dragged = false;
	const columns = () => [...board.querySelectorAll<HTMLElement>('[data-rfd-droppable-id]')];
	const spotOf = (card: HTMLElement): Spot => {
		const column = card.closest<HTMLElement>('[data-rfd-droppable-id]')!;
		return { stage: column.dataset.rfdDroppableId!, index: [...column.querySelectorAll('[data-rfd-draggable-id]')].indexOf(card) };
	};
	const target = (x: number, y: number): Spot | null => {
		const column = columns().find((c) => {
			const r = c.parentElement!.getBoundingClientRect();
			return x >= r.left && x <= r.right;
		});
		if (!column) return null;
		const cards = [...column.querySelectorAll<HTMLElement>('[data-rfd-draggable-id]')].filter((c) => c !== start?.card);
		const index = cards.filter((c) => {
			const r = c.getBoundingClientRect();
			return r.top + r.height / 2 < y;
		}).length;
		return { stage: column.dataset.rfdDroppableId!, index };
	};
	const down = (event: PointerEvent) => {
		const card = (event.target as HTMLElement).closest<HTMLElement>('[data-rfd-draggable-id]');
		if (!card || event.button !== 0) return;
		start = { x: event.clientX, y: event.clientY, card, from: spotOf(card) };
		dragged = false;
	};
	const move = (event: PointerEvent) => {
		if (!start) return;
		if (!dragged && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5) return;
		if (!dragged) {
			dragged = true;
			const r = start.card.getBoundingClientRect();
			ghost = start.card.cloneNode(true) as HTMLElement;
			ghost.style.cssText = `position: fixed; left: ${r.left}px; top: ${r.top}px; width: ${r.width}px; pointer-events: none; z-index: 5000;`;
			ghost.querySelector('[data-slot="card"]')?.classList.replace('shadow-sm', 'shadow-lg');
			ghost.querySelector('[data-slot="card"]')?.classList.add('opacity-90', 'transform', 'rotate-1');
			document.body.appendChild(ghost);
			start.card.style.opacity = '0';
		}
		ghost!.style.transform = `translate(${event.clientX - start.x}px, ${event.clientY - start.y}px)`;
		const spot = target(event.clientX, event.clientY);
		const column = spot ? columns().find((c) => c.dataset.rfdDroppableId === spot.stage) ?? null : null;
		if (column !== over) {
			over?.classList.remove('bg-muted');
			column?.classList.add('bg-muted');
			over = column;
		}
	};
	const up = (event: PointerEvent) => {
		if (!start) return;
		const from = start.from;
		const card = start.card;
		const spot = dragged ? target(event.clientX, event.clientY) : null;
		ghost?.remove();
		ghost = null;
		over?.classList.remove('bg-muted');
		over = null;
		card.style.opacity = '';
		start = null;
		if (!dragged) return;
		// the click that ends a drag opens nothing
		board.addEventListener('click', (e) => e.stopPropagation(), { capture: true, once: true });
		if (!spot || (spot.stage === from.stage && spot.index === from.index)) return;
		// the deal at that position on the board before the move (the original's `destinationDeal`), if any
		const into = columns().find((c) => c.dataset.rfdDroppableId === spot.stage);
		const before = into ? [...into.querySelectorAll<HTMLElement>('[data-rfd-draggable-id]')][spot.index] : undefined;
		board.dispatchEvent(new CustomEvent('dealmove', { detail: { deal: Number(card.dataset.rfdDraggableId), from: from.stage, to: spot.stage, at: before ? Number(before.dataset.rfdDraggableId) : null } }));
	};
	board.addEventListener('pointerdown', down);
	window.addEventListener('pointermove', move);
	window.addEventListener('pointerup', up);
	return {
		cleanup: () => {
			board.removeEventListener('pointerdown', down);
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', up);
		},
	};
};

const column = async (stage: string) =>
	(await getList('deals', { sort: { field: 'index', order: 'ASC' }, pagination: { page: 1, perPage: 100 }, filter: { stage } })).data;

/** DealListContent.tsx `updateDealStage`: the board's move as the original writes it. `at` is the deal the moved one
 * takes the place of (none: after the last). */
export async function updateDealStage(dealId: number, fromStage: string, toStage: string, at: number | null): Promise<void> {
	if (fromStage === toStage) {
		const deals = await column(fromStage);
		const source = deals.find((d) => d.id === dealId);
		if (!source) return;
		const destinationIndex = deals.find((d) => d.id === at)?.index ?? deals.length + 1;
		if (source.index > destinationIndex) {
			await Promise.all([
				...deals.filter((d) => d.index >= destinationIndex && d.index < source.index).map((d) => update('deals', d.id, { index: d.index + 1 })),
				update('deals', source.id, { index: destinationIndex }),
			]);
		} else {
			await Promise.all([
				...deals.filter((d) => d.index <= destinationIndex && d.index > source.index).map((d) => update('deals', d.id, { index: d.index - 1 })),
				update('deals', source.id, { index: destinationIndex }),
			]);
		}
		return;
	}
	const [sourceDeals, destinationDeals] = await Promise.all([column(fromStage), column(toStage)]);
	const source = sourceDeals.find((d) => d.id === dealId);
	if (!source) return;
	const destinationIndex = destinationDeals.find((d) => d.id === at)?.index ?? destinationDeals.length + 1;
	await Promise.all([
		...sourceDeals.filter((d) => d.index > source.index).map((d) => update('deals', d.id, { index: d.index - 1 })),
		...destinationDeals.filter((d) => d.index >= destinationIndex).map((d) => update('deals', d.id, { index: d.index + 1 })),
		update('deals', source.id, { index: destinationIndex, stage: toStage }),
	]);
}
