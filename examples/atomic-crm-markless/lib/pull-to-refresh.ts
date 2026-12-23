// acrm/layout/PullToRefresh.tsx: on a phone, pulling down from the top of the page shows a mark that follows the finger;
// let go past the trigger distance, the page is read again. The browser's own is off (index.css: overscroll-behavior).

import { readAgain } from './again.ts';

/** Finger travel below which a pull cannot be told from a tap. */
const GESTURE_SLOP = 8;
/** The finger's travel is damped, which makes the pull feel elastic. */
const DRAG_RESISTANCE = 0.5;
const TRIGGER_DISTANCE = 64;
const MAX_DISTANCE = 96;
const ICON = 'xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const PULLED = `<svg ${ICON} class="lucide lucide-rotate-cw size-5"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>`;
const BUSY = `<svg ${ICON} class="lucide lucide-loader-circle size-5 animate-spin"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>`;

/** The touch belongs to something else than the page: what it is on is scrolled down, or lies over the page. */
function isScrollGesture(target: EventTarget | null): boolean {
	let node = target instanceof Element ? target : null;
	if (node?.closest('[role="dialog"], [data-base-ui-portal]')) return true;
	for (; node; node = node.parentElement) if (node.scrollTop > 0) return true;
	return false;
}

export const pullToRefresh = (_el: HTMLElement) => {
	const mark = document.createElement('div');
	mark.setAttribute('aria-hidden', 'true');
	mark.className = 'fixed inset-x-0 top-0 z-50 flex justify-center pointer-events-none';
	mark.innerHTML = '<div class="-mt-12 flex size-10 items-center justify-center rounded-full bg-secondary text-secondary-foreground shadow-md"></div>';
	const face = mark.firstElementChild as HTMLElement;
	let distance = 0;
	let startY: number | null = null;
	let refreshing = false;

	const moveTo = (value: number) => {
		distance = value;
		if (!value && !refreshing) return mark.remove();
		const progress = Math.min(1, value / TRIGGER_DISTANCE);
		face.style.transform = `translateY(${value}px)`;
		face.style.opacity = String(refreshing ? 1 : progress);
		const icon = refreshing ? BUSY : PULLED;
		if (face.dataset.busy !== String(refreshing)) face.innerHTML = icon;
		face.dataset.busy = String(refreshing);
		if (!refreshing) (face.firstElementChild as SVGElement).style.transform = `rotate(${progress * 270}deg)`;
		if (!mark.isConnected) document.body.append(mark);
	};
	const start = (event: TouchEvent) => {
		startY = event.touches.length !== 1 || refreshing || isScrollGesture(event.target) ? null : event.touches[0]!.clientY;
		// A second finger in the middle of a pull ends it.
		if (startY === null && !refreshing) moveTo(0);
	};
	const move = (event: TouchEvent) => {
		if (startY === null) return;
		const delta = event.touches[0]!.clientY - startY;
		moveTo(delta <= GESTURE_SLOP ? 0 : Math.min(MAX_DISTANCE, (delta - GESTURE_SLOP) * DRAG_RESISTANCE));
	};
	const end = async () => {
		const pulled = startY !== null && distance >= TRIGGER_DISTANCE;
		startY = null;
		if (refreshing) return;
		if (!pulled) return moveTo(0);
		refreshing = true;
		moveTo(TRIGGER_DISTANCE);
		try {
			await readAgain();
		} finally {
			refreshing = false;
			moveTo(0);
		}
	};
	const cancel = () => {
		startY = null;
		if (!refreshing) moveTo(0);
	};
	const passive = { passive: true };
	document.addEventListener('touchstart', start, passive);
	document.addEventListener('touchmove', move, passive);
	document.addEventListener('touchend', end, passive);
	document.addEventListener('touchcancel', cancel, passive);
	return () => {
		document.removeEventListener('touchstart', start);
		document.removeEventListener('touchmove', move);
		document.removeEventListener('touchend', end);
		document.removeEventListener('touchcancel', cancel);
		mark.remove();
	};
};
