// Array inputs keep a fixed number of rows in the page and show the first `count`. An expression in a list's row keeps
// what it was when drawn (MARKLESS_TEMPLATE_EXPRESSION_STATIC), so the rows' `hidden` follows the count from here: a
// behaviour on the <ul>, given the state. The last row shown cannot move down.
export const showRows = (count: number) => (list: HTMLElement) => {
	const show = (n: number) => {
		[...list.children].forEach((row, i) => {
			(row as HTMLElement).hidden = i >= n;
			// The border under a row is not drawn under the last one: the hidden ones after it would be the last for the CSS.
			(row as HTMLElement).style.borderBottomWidth = i === n - 1 ? '0px' : '';
			const down = row.querySelector<HTMLButtonElement>('button[aria-label="Move down"]');
			if (down) down.disabled = i >= n - 1;
		});
	};
	show(count);
	let shown = count;
	return {
		update(n: number) {
			show(n);
			// A row just added takes the focus, in its first field.
			if (n > shown) list.children[n - 1]?.querySelector<HTMLElement>('input:not([type="hidden"], [tabindex="-1"])')?.focus();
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

export function moveRow(event: Event, by: -1 | 1): void {
	const { row, shown } = placeOf(event);
	const other = shown[shown.indexOf(row) + by];
	if (other) swapRows(row, other);
}

/** Empties the row, the ones after it moving up; answers how many are left. */
export function removeRow(event: Event): number {
	const { row, shown } = placeOf(event);
	for (let i = shown.indexOf(row); i < shown.length - 1; i++) swapRows(shown[i]!, shown[i + 1]!);
	for (const field of fieldsOf(shown.at(-1)!)) field.value = field.type === 'color' ? '#000000' : '';
	return shown.length - 1;
}
