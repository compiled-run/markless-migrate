// The menu of a grid's rows: one for all of them, opened at the row whose button was pressed.
export function openRowMenu(menu: HTMLElement | undefined, button: HTMLElement): void {
	if (!menu) return;
	menu.querySelector('a')!.href = button.dataset.href ?? '';
	menu.showPopover();
	const { left, bottom, top } = button.getBoundingClientRect();
	const { offsetWidth, offsetHeight } = menu;
	menu.style.left = `${Math.min(left, innerWidth - offsetWidth - 8)}px`;
	menu.style.top = `${bottom + 4 + offsetHeight > innerHeight ? top - offsetHeight - 4 : bottom + 4}px`;
	menu.querySelector<HTMLElement>('[role=menuitem]')?.focus();
}

export function stepMenu(event: KeyboardEvent): void {
	if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
	event.preventDefault();
	const items = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=menuitem]')];
	const at = items.indexOf(document.activeElement as HTMLElement) + (event.key === 'ArrowDown' ? 1 : -1);
	items[(at + items.length) % items.length]?.focus();
}
