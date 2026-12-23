// The deals board's dialogs (a deal, its form, a new deal) are pages of their own over the board. A press shows its dialog at
// once, as `opening` (components/deals/opening.tsrx) with what the board knows and has asked for ahead (lib/deal-ahead.ts);
// the page follows with the dialog itself.
import { navigate } from '@markless/router';
import { askAhead, fillOpened } from './deal-ahead.ts';
import type { DealCard } from './deals.ts';
import { keepPlace } from './place-kept.ts';

export const DEAL_CONTENT = 'lg:max-w-4xl p-4 overflow-y-auto max-h-9/10 top-1/20 translate-y-0';
export const FORM_CONTENT = 'lg:max-w-4xl overflow-y-auto max-h-9/10 top-1/20 translate-y-0';

export interface Opening {
	readonly card?: DealCard;
	readonly create?: true;
}
const CARD = '[data-rfd-draggable-id]';
const put = (opening: Opening) => document.getElementById('deal-dialogs')?.dispatchEvent(new CustomEvent('dealdialog', { detail: opening }));

export function openDeal(card: DealCard): void {
	put({ card });
	keepPlace();
	void navigate(`/deals/${card.id}/show`, { replace: true, scroll: false });
}
const open = () => [...document.querySelectorAll<HTMLElement>('[data-slot="dialog-content"]')].find((dialog) => dialog.closest('#deal-dialogs') && !dialog.closest('[data-closed]'));

/** What the board shows of a deal before it is loaded again: its new fields, or null for what was loaded. */
export const showChanged = (id: number, fields: Partial<DealCard> | null): void => {
	document.querySelector('[data-board]')?.dispatchEvent(new CustomEvent('dealchange', { detail: { id, fields } }));
};

/** Escape with the focus outside the dialog. One listener for as long as the document stays: a page put in another's place
 * takes some 15 ms to put its own listeners back, and a press in between, right after a save, was lost. */
let listening = false;
function escape(event: KeyboardEvent): void {
	const dialog = event.key === 'Escape' && !event.defaultPrevented && open();
	// Inside a dialog its own handler closes it; an open list or menu closes itself.
	if (!dialog || (event.target as Element).closest?.('[role="dialog"], [role="alertdialog"], [role="listbox"], [role="menu"]')) return;
	dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: false }));
}

/** A card pressed while the board's page is on its way, its dialog closed a moment ago: the page still there may go before its
 * own handler has run, and the press with it. It waits for the board's page. */
let pressed: string | undefined;
function hold(event: MouseEvent): void {
	if (!event.isTrusted || event.button !== 0 || location.pathname === '/deals' || open()) return;
	const card = (event.target as Element | null)?.closest?.<HTMLElement>(CARD);
	if (!card) return;
	event.preventDefault();
	event.stopImmediatePropagation();
	pressed = card.dataset.rfdDraggableId;
}
function press(): void {
	const id = pressed;
	pressed = undefined;
	if (id && location.pathname === '/deals') document.querySelector<HTMLElement>(`[data-rfd-draggable-id="${id}"]`)?.click();
}

/** On the dialogs' element: "New Deal" pressed, and what is asked for ahead. */
export const dealDialogs = (host: HTMLElement) => {
	const click = (event: MouseEvent) => {
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		// The link itself goes on to the address.
		if ((event.target as Element).closest('a[href="/deals/create"]')) put({ create: true });
	};
	// Back while the page is on its way: the router lets go of that page, and the dialog shown for it goes.
	const back = () => host.dispatchEvent(new CustomEvent('dealleft'));
	const stopAsking = askAhead();
	const stopFilling = fillOpened(host);
	if (!listening) addEventListener('keydown', escape);
	listening = true;
	addEventListener('click', hold, true);
	addEventListener('click', click, true);
	addEventListener('atomicawake', press);
	// The page may have said so before this listened.
	if (pressed) setTimeout(press, 60);
	addEventListener('popstate', back);
	return () => {
		stopAsking();
		stopFilling();
		removeEventListener('click', hold, true);
		removeEventListener('click', click, true);
		removeEventListener('atomicawake', press);
		removeEventListener('popstate', back);
	};
};
