// The focus over a page drawn again: the element that had it is another one then.

/** Remembers what has the focus; the function given back puts it on the same control of the page as it is now. */
export function holdFocus(): () => void {
	const had = document.activeElement;
	if (!(had instanceof HTMLElement) || had === document.body) return () => {};
	const { id } = had;
	const same = () => [...document.querySelectorAll<HTMLElement>(had.tagName)].filter((el) => el.getClientRects().length && el.getAttribute('aria-label') === had.getAttribute('aria-label') && (el.matches('input, textarea') ? el.getAttribute('name') === had.getAttribute('name') : el.textContent === had.textContent));
	const were = id ? [] : same();
	const at = were.indexOf(had);
	return () => {
		let tries = 15;
		// Another number of them: it may have gone with its row. What the browser draws itself comes a little later.
		const look = () => {
			if (document.activeElement !== document.body) return;
			const now = same();
			const el = id ? document.getElementById(id) : now.length === were.length ? now[at] : undefined;
			if (el) el.focus({ preventScroll: true });
			else if (tries--) requestAnimationFrame(look);
		};
		look();
	};
}
