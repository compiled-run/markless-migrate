// The deals board's dialogs (a deal, its form, a new deal) have addresses of their own, whose pages the server draws.
// They answer a press at once all the same, and the address follows: closing takes the dialog away, then goes to the
// board's address; a deal, or a new one, opens with what the board knows of it, and the server's page is fitted into the
// open dialog when it comes. Closing takes the dialog's own element away
// rather than changing state, which would show only with the next page where a handler returns its navigation (LOG M39).
// (Drawn whole in the browser they fail on 0.25.0: LOG M28, M40.)
import { navigate } from '@markless/router';
import { askAhead, fillOpened } from './deal-ahead.ts';
import { listAddress } from './list-memory.ts';
import { takeAway } from './popups.ts';
import type { Labeled } from './config.ts';
import { update, type Row } from './data.ts';
import { sumColumn } from './deal-drag.ts';
import { categoryLabels, compactMoney, type DealCard } from './deals.ts';
import { notify } from './notify.ts';
import { keepPlace } from './place-kept.ts';
import { refresh } from './refresh.ts';

export interface DealDialog {
	readonly kind: '' | 'show' | 'edit' | 'create';
	readonly id: number;
	/** Opened here: what the board knows of the deal, until the server's page is there. */
	readonly card?: DealCard;
}

export function dealDialog(path: string): DealDialog {
	if (path === '/deals/create') return { kind: 'create', id: 0 };
	const [, id, show] = /^\/deals\/(\d+)(\/show)?\/?$/.exec(path) ?? [];
	return id ? { kind: show ? 'show' : 'edit', id: Number(id) } : { kind: '', id: 0 };
}
const CARD = '[data-rfd-draggable-id]';
const put = (dialog: DealDialog) => document.getElementById('deal-dialogs')?.dispatchEvent(new CustomEvent('dealdialog', { detail: dialog }));

export function openDeal(card: DealCard): void {
	put({ kind: 'show', id: card.id, card });
	// Closed a moment ago, the board's page still on its way: the address is this deal's yet, and going there would do nothing.
	if (location.pathname === `/deals/${card.id}/show`) void refresh();
	else {
		keepPlace();
		void navigate(`/deals/${card.id}/show`, { replace: true, scroll: false });
	}
}
const open = () => document.querySelector<HTMLElement>('#deal-dialogs [data-slot="dialog-portal"]:not([data-taken])');
export const dialogOpen = (): boolean => open() !== null;
const takeOpenAway = () => {
	const dialog = open();
	if (dialog) takeAway(dialog);
};
/** Takes the open dialog away. The promise: the board's page is there. */
export function closeDealDialog(): Promise<void> {
	takeOpenAway();
	const letGo = holdPresses();
	return navigate(listAddress('/deals'), { scroll: false }).finally(letGo);
}

/** A card pressed while the board's page is on its way: the page still there may go before its own handler has run, and the press
 * with it. It waits for the board's page. */
let presses = 0;
function holdPresses(): () => void {
	const mine = ++presses;
	let pressed: string | undefined;
	const hold = (event: MouseEvent) => {
		const card = (event.target as Element | null)?.closest?.<HTMLElement>(CARD);
		if (!card || !event.isTrusted || event.button !== 0 || location.pathname === '/deals') return;
		event.preventDefault();
		event.stopImmediatePropagation();
		pressed = card.dataset.rfdDraggableId;
	};
	addEventListener('click', hold, true);
	return () => {
		removeEventListener('click', hold, true);
		// Unless something else has been closed or opened since.
		if (pressed && mine === presses && location.pathname === '/deals' && !dialogOpen()) document.querySelector<HTMLElement>(`[data-rfd-draggable-id="${pressed}"]`)?.click();
	};
}

/** The deal's card as it will be, and its column's sum. Another stage or company comes with the server's page. The function
 * given back puts it as it was. */
function showOnBoard(id: number, deal: Row, choices: readonly Labeled[], currency: string): () => void {
	const card = document.querySelector<HTMLElement>(`[data-rfd-draggable-id="${id}"]`);
	const title = card?.querySelector('[data-card="title"]');
	const line = card?.querySelector('[data-card="line"]');
	if (!card || !title || !line) return () => {};
	const was = { title: title.textContent, line: line.textContent, amount: card.dataset.amount };
	const put = (name: string | null, below: string | null, amount: string | undefined) => {
		title.textContent = name;
		line.textContent = below;
		card.dataset.amount = amount;
		const column = card.closest<HTMLElement>('[data-rfd-droppable-id]');
		if (column) sumColumn(column);
	};
	const labels = categoryLabels(deal.categories, choices);
	put(deal.name, `${compactMoney(deal.amount, currency)}${labels ? `, ${labels}` : ''}`, String(deal.amount));
	return () => put(was.title, was.line, was.amount);
}

/** Saves the edit dialog's form: the board shows it with the press, and as it was if the server refuses. The dialog, and what was
 * typed, stay until the server has it; then the deal opens. */
export async function saveDeal(id: number, deal: Row, form: HTMLElement, choices: readonly Labeled[], currency: string): Promise<void> {
	const back = showOnBoard(id, deal, choices, currency);
	try {
		await update('deals', id, deal);
	} catch (error) {
		back();
		throw error;
	}
	notify('resources.deals.updated');
	if (form.isConnected && !form.closest('[data-taken]')) await navigate(`/deals/${id}/show`, { scroll: false });
	// Closed meanwhile. A board still on its way is asked for again by the router, as something was written.
	else if (location.pathname === '/deals') await refresh();
}

/** Escape with the focus outside the dialog. One listener for as long as the document stays: a page put in another's place
 * takes some 15 ms to put its own listeners back, and a press in between, right after a save, was lost. */
let listening = false;
function escape(event: KeyboardEvent): void {
	if (event.key !== 'Escape' || event.defaultPrevented || !dialogOpen()) return;
	// Inside the dialog its own listener closes it; an open list or menu closes itself.
	if ((event.target as Element).closest?.('[role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"]')) return;
	void closeDealDialog();
}

/** On the dialogs' element: "New Deal" pressed, and Back out of a dialog. */
export const dealDialogs = (host: HTMLElement) => {
	const click = (event: MouseEvent) => {
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		// The link itself goes on to the address.
		if ((event.target as Element).closest('a[href="/deals/create"]')) put({ kind: 'create', id: 0 });
	};
	const back = () => {
		if (location.pathname === '/deals') takeOpenAway();
	};
	const stopAsking = askAhead();
	const stopFilling = fillOpened(host);
	if (!listening) addEventListener('keydown', escape);
	listening = true;
	addEventListener('click', click, true);
	addEventListener('popstate', back, true);
	return () => {
		stopAsking();
		stopFilling();
		removeEventListener('click', click, true);
		removeEventListener('popstate', back, true);
	};
};
