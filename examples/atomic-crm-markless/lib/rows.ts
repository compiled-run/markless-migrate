/** Once the list is drawn: the focus in the row's first field, or on its button of that name (on nothing where that has become
 * unusable: the row can go no further). */
export function focusRow(list: string, at: number, button?: string): void {
	requestAnimationFrame(() => {
		const row = document.querySelector(`[data-list="${list}"]`)?.children[at];
		const on = button ? row?.querySelector<HTMLButtonElement>(`button[aria-label="${button}"]`) : row?.querySelector<HTMLElement>('input:not([type="hidden"])');
		if (on instanceof HTMLButtonElement && on.disabled) (document.activeElement as HTMLElement | null)?.blur();
		else on?.focus({ preventScroll: Boolean(button) });
	});
}
