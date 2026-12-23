/** Arrow keys walk the options of a list that has a search field above it. */
export function stepOptions(event: KeyboardEvent): void {
	if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
	const box = event.currentTarget as HTMLElement;
	const options = [...box.querySelectorAll<HTMLElement>('[role="option"]')];
	const at = options.indexOf(document.activeElement as HTMLElement);
	if (event.key === 'Enter') {
		if (at < 0 && options[0]) {
			event.preventDefault();
			options[0].click();
		}
		return;
	}
	event.preventDefault();
	if (event.key === 'ArrowUp' && at <= 0) box.querySelector('input')?.focus();
	else options[event.key === 'ArrowDown' ? Math.min(at + 1, options.length - 1) : at - 1]?.focus();
}

/** A choice made with the pointer gives the keyboard back to the button over the list. */
export function toButton(event: Event): void {
	const list = (event.target as HTMLElement).closest('[role=dialog]');
	list?.parentElement?.querySelector<HTMLElement>('[role=combobox]')?.focus({ preventScroll: true });
}

/** The search field over a list: it has the cursor when the list opens, and the list shows what is chosen now. */
export const openList = (open: boolean) => (box: HTMLElement) => {
	const update = (now: boolean) => {
		if (!now) return;
		requestAnimationFrame(() => {
			box.querySelector('input')?.focus({ preventScroll: true });
			box.parentElement?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
		});
	};
	update(open);
	return { update };
};
