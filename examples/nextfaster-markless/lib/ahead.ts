/** The original fetches the big picture of every product card on the page, last in line. Here only of the cards on the screen. */
export function fetchAhead(cards: HTMLElement): () => void {
	const seen = new IntersectionObserver((entries) => {
		for (const { isIntersecting, target } of entries) {
			if (!isIntersecting) continue;
			seen.unobserve(target);
			const img = new Image();
			img.fetchPriority = 'low';
			img.decoding = 'async';
			img.srcset = (target as HTMLElement).dataset.picture ?? '';
		}
	});
	for (const card of cards.querySelectorAll('[data-picture]')) seen.observe(card);
	return () => seen.disconnect();
}
