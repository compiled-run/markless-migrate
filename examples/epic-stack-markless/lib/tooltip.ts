// The original's Radix tooltips on the home page's logos: open 700 ms after the pointer rests on a logo (at once on
// focus), above it, centred, 4px away; closed when the pointer or focus leaves, or on Escape.
let timer: ReturnType<typeof setTimeout> | undefined;

export function hoverSoon(open: () => void) {
	clearTimeout(timer);
	timer = setTimeout(open, 700);
}

export function cancelHover() {
	clearTimeout(timer);
}

export const placeTooltip = (href: string) => (wrapper: HTMLElement) => {
	const trigger = document.querySelector<HTMLElement>(`a[data-slot="tooltip-trigger"][href="${href}"]`);
	if (!trigger) return;
	const anchor = trigger.getBoundingClientRect();
	const content = wrapper.getBoundingClientRect();
	const x = Math.round(anchor.left + anchor.width / 2 - content.width / 2);
	const y = Math.round(anchor.top - 4 - content.height);
	wrapper.style.transform = `translate(${x}px, ${y}px)`;
	wrapper.style.setProperty('--radix-popper-transform-origin', `50% ${Math.round(content.height + 4)}px`);
};
