/**
 * Calls `again` when the search form inside `box` is sent for what the page already shows: the original asks the server
 * again, the router leaves the page as it is. A listener of its own, because a submit handler in the markup would take
 * the form away from the router, which follows it in place.
 */
export function onRepeatedSearch(box: Element, again: () => void) {
	const listen = (event: Event) => {
		const words = new FormData(event.target as HTMLFormElement).get('search') ?? '';
		if (words === (new URLSearchParams(location.search).get('search') ?? '')) again();
	};
	box.addEventListener('submit', listen);
	return () => box.removeEventListener('submit', listen);
}
