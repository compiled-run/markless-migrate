// Lists the browser builds after the page loaded (search results, autocomplete options): Markless 0.25 cannot add
// or change rows of a list after load (LOG M11, M13), so these are drawn as HTML by a behaviour that redraws on
// every change of its state, as a library would draw into its element. Clicks are read off `data-*` attributes.
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]!);

/** A behaviour drawing `html(a, b)` into its element, again whenever `a` or `b` changes. */
export const drawHtml = <A, B>(html: (a: A, b: B) => string) => (a: A, b: B) => (el: HTMLElement) => {
	let last: [A, B] = [a, b];
	// `load` does not bubble: caught on its way down.
	el.addEventListener('load', (event) => {
		const image = event.target as HTMLElement;
		if (!image.matches('[data-slot="avatar-image"][hidden]')) return;
		image.previousElementSibling?.remove();
		image.hidden = false;
	}, true);
	const draw = () => {
		el.innerHTML = last[0] === undefined ? '' : html(last[0], last[1]);
	};
	draw();
	return {
		update(nextA: A, nextB: B) {
			last = [nextA, nextB];
			draw();
		},
		cleanup: () => {
			el.innerHTML = '';
		},
	};
};
