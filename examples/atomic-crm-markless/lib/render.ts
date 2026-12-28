// Lists the browser builds after the page loaded (search results, autocomplete options): Markless 0.25 cannot add
// or change rows of a list after load (LOG M11, M13), so these are drawn as HTML by a behaviour that redraws on
// every change of its state, as a library would draw into its element. Clicks are read off `data-*` attributes.
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]!);

/** cmdk draws its list and at once selects the first item (lib/command-keys.ts moves it from there). */
const selectFirst = (el: HTMLElement) => {
	const first = el.querySelector('[cmdk-item]:not([aria-disabled="true"])');
	for (const name of ['aria-selected', 'data-selected']) first?.setAttribute(name, 'true');
};

/** A behaviour drawing `html(a, b)` into its element, again whenever `a` or `b` changes. */
export const drawHtml = <A, B>(html: (a: A, b: B) => string) => (a: A, b: B) => (el: HTMLElement) => {
	let last: [A, B] = [a, b];
	const draw = () => {
		el.innerHTML = last[0] === undefined ? '' : html(last[0], last[1]);
		selectFirst(el);
	};
	draw();
	return {
		update(nextA: A, nextB: B) {
			last = [nextA, nextB];
			draw();
		},
		// What it drew stays: a popup is still seen while it fades.
		cleanup: () => {},
	};
};
