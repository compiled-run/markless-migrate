import { setItem } from '@/lib/storage';

/** Lists as cards or as tables: one choice for every list, kept for the next visit. */
export function toggleCards(button: HTMLElement): void {
	const box = button.closest<HTMLElement>('[data-grid]')!;
	const cards = box.toggleAttribute('data-cards');
	setItem('umami.datagrid.displayMode', cards ? 'cards' : 'table');
	dispatchEvent(new Event('umami:prefs'));
}
