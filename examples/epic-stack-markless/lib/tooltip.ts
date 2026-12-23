// The original's Radix tooltips (the home page's logos, the connections page's button): open 700 ms after the pointer first moves on a logo (at once on
// focus from the keyboard), above it, centred, 4px away; closed when the pointer or focus leaves, on a press, on Escape
// and when the page scrolls. As Radix, only a move counts, so a logo that scrolls under a resting pointer stays closed,
// and a press keeps it closed until the pointer leaves.
let timer: ReturnType<typeof setTimeout> | undefined;
// What the pointer is on. An element that goes away under the pointer never says that it was left.
let over: Element | null = null;
let pressed = false;

export function hoverSoon(event: PointerEvent, open: () => void) {
	const trigger = (event.target as Element).closest('[data-slot="tooltip-trigger"]');
	if (over === trigger || event.pointerType === 'touch') return;
	clearTimeout(timer);
	over = trigger;
	timer = setTimeout(open, 700);
}

export function leaveHover() {
	clearTimeout(timer);
	over = null;
}

export function pressHover() {
	clearTimeout(timer);
	pressed = true;
	document.addEventListener('pointerup', () => (pressed = false), { once: true });
}

/** Whether a focus came with a press, which opens nothing. */
export const focusFromPress = () => pressed;

/** Places an open tooltip by the logo before it, and closes it on Escape or when the page scrolls. */
export function showTooltip(wrapper: HTMLElement, close: () => void) {
	const trigger = wrapper.previousElementSibling;
	if (!trigger) return;
	const anchor = trigger.getBoundingClientRect();
	// Its own size, without the opening animation's scale.
	const content = wrapper.firstElementChild as HTMLElement;
	const size = getComputedStyle(content);
	const [width, height] = [Number.parseFloat(size.width), Number.parseFloat(size.height)];
	const x = Math.round(anchor.left + anchor.width / 2 - width / 2);
	// Under the logo where there is no room above it.
	const above = anchor.top - 4 - height >= 0;
	content.dataset.side = above ? 'top' : 'bottom';
	wrapper.style.transform = `translate(${x}px, ${Math.round(above ? anchor.top - 4 - height : anchor.bottom + 4)}px)`;
	wrapper.style.setProperty('--radix-popper-transform-origin', above ? `50% ${Math.round(height + 4)}px` : '50% -4px');
	const key = (event: KeyboardEvent) => {
		if (event.key === 'Escape') close();
	};
	const scroll = (event: Event) => {
		if ((event.target as Node | null)?.contains(trigger)) close();
	};
	document.addEventListener('keydown', key);
	addEventListener('scroll', scroll, { capture: true });
	return () => {
		document.removeEventListener('keydown', key);
		removeEventListener('scroll', scroll, { capture: true });
	};
}
