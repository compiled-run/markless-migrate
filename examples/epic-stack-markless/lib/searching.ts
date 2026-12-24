// A search on its way, as the original shows it (StatusButton in app/components/search-bar.tsx, useDelayedIsPending in
// app/routes/users/index.tsx): after 400 ms the search buttons spin and the results are dimmed, for at least 300 ms.
// The spinners are in the page from the start, hidden (components/search-bar.tsrx): Markless counts a page's elements when it wakes, and one
// put in by hand while a page arrives or wakes would shift the count and leave everything after it dead.

const DELAY = 400;
const LEAST = 300;
let timer: ReturnType<typeof setTimeout> | undefined;
let since = 0;

const spin = (on: boolean) => {
	for (const el of document.querySelectorAll<HTMLElement>('[data-searching]')) el.hidden = !on;
};

function draw() {
	spin(true);
	if (location.pathname === '/users') document.querySelector('main > ul')?.classList.add('opacity-50');
}

function clear() {
	since = 0;
	spin(false);
	if (location.pathname === '/users') document.querySelector('main > ul')?.classList.remove('opacity-50');
}

export function searchSent() {
	clearTimeout(timer);
	if (since) return;
	timer = setTimeout(() => {
		since = Date.now();
		draw();
	}, DELAY);
}

/** The answer is on the page (a new one, or the same with its data loaded again). */
export function searchAnswered() {
	clearTimeout(timer);
	if (!since) return;
	const left = LEAST - (Date.now() - since);
	if (left <= 0) return clear();
	draw();
	timer = setTimeout(clear, left);
}
