// A search on its way, as the original shows it (StatusButton in app/components/search-bar.tsx, useDelayedIsPending in
// app/routes/users/index.tsx): after 400 ms the search buttons spin and the results are dimmed, for at least 300 ms.
import sprite from '../assets/sprite.svg?url';

const DELAY = 400;
const LEAST = 300;
let timer: ReturnType<typeof setTimeout> | undefined;
let since = 0;

const spinner = `<div role="status" data-searching class="inline-flex size-6 items-center justify-center"><svg class="size-[1em] inline self-center animate-spin"><title>loading</title><use href="${sprite}#update"></use></svg></div>`;

function draw() {
	for (const button of document.querySelectorAll('form[action="/users"] button[type="submit"]')) if (!button.querySelector('[data-searching]')) button.insertAdjacentHTML('beforeend', spinner);
	if (location.pathname === '/users') document.querySelector('main > ul')?.classList.add('opacity-50');
}

function clear() {
	since = 0;
	for (const el of document.querySelectorAll('[data-searching]')) el.remove();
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
