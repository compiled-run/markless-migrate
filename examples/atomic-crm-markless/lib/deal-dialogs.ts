// The deals board's dialogs (a deal, its form, a new deal) have addresses of their own, whose pages the server draws.
// They answer a press at once all the same, and the address follows: closing takes the dialog away, then goes to the
// board's address; a deal, or a new one, opens with what the board knows of it, and the server's page is fitted into the
// open dialog when it comes. Closing takes the dialog's own element away
// rather than changing state, which would show only with the next page where a handler returns its navigation (LOG M39).
// (Drawn whole in the browser they fail on 0.25.0: LOG M28, M40.)
import { navigate } from '@markless/router';
import { listAddress } from './list-memory.ts';
import { takeAway } from './popups.ts';
import type { DealCard } from './deals.ts';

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
const put = (dialog: DealDialog) => document.getElementById('deal-dialogs')?.dispatchEvent(new CustomEvent('dealdialog', { detail: dialog }));

export function openDeal(card: DealCard): void {
	put({ kind: 'show', id: card.id, card });
	void navigate(`/deals/${card.id}/show`, { scroll: false });
}
const open = () => document.querySelector<HTMLElement>('#deal-dialogs [data-slot="dialog-portal"]');
const takeOpenAway = () => {
	const dialog = open();
	if (dialog) takeAway(dialog);
};
/** Takes the open dialog away. The promise: the board's page is there. */
export function closeDealDialog(): Promise<void> {
	takeOpenAway();
	return navigate(listAddress('/deals'), { scroll: false });
}

/** On the dialogs' element: "New Deal" pressed, and Back out of a dialog. */
export const dealDialogs = (_host: HTMLElement) => {
	const click = (event: MouseEvent) => {
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		// The link itself goes on to the address.
		if ((event.target as Element).closest('a[href="/deals/create"]')) put({ kind: 'create', id: 0 });
	};
	const back = () => {
		if (location.pathname === '/deals') takeOpenAway();
	};
	addEventListener('click', click, true);
	addEventListener('popstate', back, true);
	return () => {
		removeEventListener('click', click, true);
		removeEventListener('popstate', back, true);
	};
};
