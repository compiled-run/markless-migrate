const KEY = 'welcome-toast=3';
let shown: HTMLElement | undefined;

const toast = `<ol dir="ltr" tabindex="-1" data-sonner-toaster="true" data-theme="light" data-y-position="bottom" data-x-position="right" style="--offset:32px;--width:356px;--gap:14px">
<li aria-live="polite" aria-atomic="true" role="status" tabindex="0" data-sonner-toast="" data-styled="true" data-mounted="false" data-promise="false" data-removed="false" data-visible="true" data-y-position="bottom" data-x-position="right" data-index="0" data-front="true" data-swiping="false" data-dismissible="true" data-swipe-out="false" data-expanded="false" style="--index:0;--toasts-before:0;--z-index:1;--offset:0px"><button type="button" aria-label="Close toast" data-disabled="false" data-close-button="true"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button><div data-content=""><div data-title="">🚀 Welcome to NextFaster!</div><div data-description="">This is a highly performant e-commerce template using Next.js. All of the 1M products on this site are AI generated.<hr class="my-2">This demo is to highlight the speed a full-stack Next.js site can achieve. <a href="https://github.com/ethanniser/NextFaster" class="font-semibold text-accent1 hover:underline" target="_blank">Get the Source</a>.</div></div></li></ol>`;

/** The original's one toast (sonner 1.5): until it is dismissed, by its button or by dragging it down, on windows tall enough. */
export function welcome(place: HTMLElement): void {
	if (shown) return void place.append(shown);
	if (innerHeight < 850 || document.cookie.includes(KEY)) return;
	place.innerHTML = toast;
	const list = (shown = place.firstElementChild as HTMLElement);
	const item = list.querySelector('li')!;
	const height = item.getBoundingClientRect().height;
	list.style.setProperty('--front-toast-height', `${height}px`);
	item.style.setProperty('--initial-height', `${height}px`);
	requestAnimationFrame(() => requestAnimationFrame(() => (item.dataset.mounted = 'true')));
	const dismiss = () => {
		if (item.dataset.removed === 'true') return;
		item.dataset.removed = 'true';
		document.cookie = `${KEY};max-age=31536000;path=/`;
		setTimeout(() => list.remove(), 200);
	};
	item.querySelector('button')!.addEventListener('click', dismiss);
	let from: { y: number; at: number } | undefined;
	let by = 0;
	item.addEventListener('pointerdown', (event) => {
		if ((event.target as Element).closest('button, a')) return;
		item.setPointerCapture(event.pointerId);
		item.dataset.swiping = 'true';
		from = { y: event.clientY, at: Date.now() };
		by = 0;
	});
	item.addEventListener('pointermove', (event) => {
		if (!from) return;
		by = Math.max(0, event.clientY - from.y);
		item.style.setProperty('--swipe-amount', `${by}px`);
	});
	const end = () => {
		if (!from) return;
		if (by >= 20 || by / (Date.now() - from.at) > 0.11) {
			item.dataset.swipeOut = 'true';
			dismiss();
		} else item.style.setProperty('--swipe-amount', '0px');
		item.dataset.swiping = 'false';
		from = undefined;
	};
	item.addEventListener('pointerup', end);
	item.addEventListener('pointercancel', end);
}
