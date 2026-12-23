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
