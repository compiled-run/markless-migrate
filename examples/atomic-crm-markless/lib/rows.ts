import { tips } from './tooltips.ts';

// Array inputs keep a fixed number of rows in the page and show the first `count`. An expression in a list's row keeps
// what it was when drawn (MARKLESS_TEMPLATE_EXPRESSION_STATIC), so the rows' `hidden` follows the count from here: a
// behaviour on the <ul>, given the state. The last row shown cannot move down.
/** `focus` false: the original leaves the focus on "Add". */
export const showRows = (count: number, focus = true) => (list: HTMLElement) => {
	const show = (n: number) => {
		[...list.children].forEach((row, i) => {
			(row as HTMLElement).hidden = i >= n;
			// The border under a row is not drawn under the last one: the hidden ones after it would be the last for the CSS.
			(row as HTMLElement).style.borderBottomWidth = i === n - 1 ? '0px' : '';
			const down = row.querySelector<HTMLButtonElement>('button[aria-label="Move down"]');
			if (down) down.disabled = i >= n - 1;
			for (const button of row.querySelectorAll('button')) button.toggleAttribute('data-disabled', button.disabled);
		});
	};
	show(count);
	let shown = count;
	return {
		update(n: number) {
			show(n);
			// A row just added takes the focus, in its first field.
			if (focus && n > shown) list.children[n - 1]?.querySelector<HTMLElement>('input:not([type="hidden"], [tabindex="-1"])')?.focus();
			shown = n;
		},
	};
};

// The settings' lists: values move between the rows' fields, as the form library moves them. All is read off the page:
// a handler in a row does not get its component's props and state as they are now.
const fieldsOf = (row: Element) => [...row.querySelectorAll<HTMLInputElement>('input[name]')];
function swapRows(a: Element, b: Element): void {
	const other = fieldsOf(b);
	fieldsOf(a).forEach((field, i) => {
		[field.value, other[i]!.value] = [other[i]!.value, field.value];
	});
}
function placeOf(event: Event): { row: Element; shown: Element[] } {
	const row = (event.target as Element).closest('li')!;
	return { row, shown: [...row.parentElement!.children].filter((r) => !(r as HTMLElement).hidden) };
}

/** On the list itself: "Move up" or "Move down" was pressed. (On the buttons, in an `@if` of a row, a handler ran in the first
 * row only: LOG M38.) The focus goes with the row, unless it can go no further. */
export function moveRow(event: MouseEvent): void {
	const button = (event.target as Element).closest<HTMLButtonElement>('button[aria-label="Move up"], button[aria-label="Move down"]');
	if (!button) return;
	const { row, shown } = placeOf(event);
	const other = shown[shown.indexOf(row) + (button.getAttribute('aria-label') === 'Move up' ? -1 : 1)];
	if (!other) return;
	swapRows(row, other);
	const same = other.querySelector<HTMLButtonElement>(`button[aria-label="${button.getAttribute('aria-label')}"]`)!;
	tips.quietly(() => (same.disabled ? button.blur() : same.focus({ preventScroll: true })));
	if (event.detail) tips.show(button);
}

/** Empties the row, the ones after it moving up; answers how many are left. */
export function removeRow(event: MouseEvent): number {
	const { row, shown } = placeOf(event);
	for (let i = shown.indexOf(row); i < shown.length - 1; i++) swapRows(shown[i]!, shown[i + 1]!);
	for (const field of fieldsOf(shown.at(-1)!)) field.value = field.type === 'color' ? '#000000' : '';
	// The button pressed is gone with its row in the original; under the pointer is the next one's.
	const button = (event.target as Element).closest('button')!;
	tips.quietly(() => button.blur());
	if (event.detail && row !== shown.at(-1)) tips.show(button);
	return shown.length - 1;
}

/** All of its rows emptied, as they come back when added again. */
export function emptyRows(list: Element | null): void {
	for (const row of list?.children ?? []) for (const field of fieldsOf(row)) field.value = field.type === 'color' ? '#000000' : '';
}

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
