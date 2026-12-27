import { tips } from './tooltips.ts';

/** As soon as the list is drawn: the focus in the row's first field, or on its button of that name (on nothing where that has
 * become unusable: the row can go no further). Not a frame later: by then another field may have the focus, and be typed in. */
export function focusRow(list: string, at: number, button?: string): void {
	const drawn = document.querySelector(`[data-list="${list}"]`);
	if (!drawn) return;
	const look = () => {
		const row = drawn.children[at];
		// The list may change in steps, a row taken out before among them.
		if (!row) return;
		seen.disconnect();
		const on = button ? row.querySelector<HTMLButtonElement>(`button[aria-label="${button}"]`) : row.querySelector<HTMLElement>('input:not([type="hidden"])');
		if (on instanceof HTMLButtonElement && on.disabled) (document.activeElement as HTMLElement | null)?.blur();
		else if (button) tips.quietly(() => on?.focus({ preventScroll: true }));
		else on?.focus();
	};
	const seen = new MutationObserver(look);
	seen.observe(drawn, { childList: true });
	// Drawn already: the code for it was there. (A row that only moves was there before.)
	if (!button) look();
}
