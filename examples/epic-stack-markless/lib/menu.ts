// The keyboard and placement a Radix dropdown menu gives the original's user menu: below its trigger, aligned to
// its end, 8px away; arrows, Home and End move between items; a press outside closes it.

const items = (menu: HTMLElement | undefined) =>
	menu ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([data-disabled])')) : [];

export function focusItem(menu: HTMLElement | undefined, which: 'first' | 'last') {
	const list = items(menu);
	(which === 'first' ? list[0] : list[list.length - 1])?.focus();
}

export function menuKeys(menu: HTMLElement | undefined, event: KeyboardEvent) {
	const list = items(menu);
	if (!list.length) return;
	const index = list.indexOf(document.activeElement as HTMLElement);
	let next: HTMLElement | undefined;
	if (event.key === 'ArrowDown') next = list[index < 0 ? 0 : Math.min(index + 1, list.length - 1)];
	else if (event.key === 'ArrowUp') next = list[index < 0 ? list.length - 1 : Math.max(index - 1, 0)];
	else if (event.key === 'Home' || event.key === 'PageUp') next = list[0];
	else if (event.key === 'End' || event.key === 'PageDown') next = list[list.length - 1];
	else if (event.key.length === 1 && /\S/.test(event.key)) {
		const key = event.key.toLowerCase();
		const after = [...list.slice(index + 1), ...list.slice(0, index + 1)];
		next = after.find((item) => item.textContent?.trim().toLowerCase().startsWith(key));
	}
	if (next) {
		event.preventDefault();
		next.focus();
	}
}

export const placeMenu = (trigger: HTMLElement | undefined, close: () => void) => (wrapper: HTMLElement) => {
	const place = () => {
		if (!trigger) return;
		const anchor = trigger.getBoundingClientRect();
		const content = wrapper.getBoundingClientRect();
		const x = Math.max(0, Math.round(anchor.right - content.width));
		const y = Math.round(anchor.bottom + 8);
		wrapper.style.transform = `translate(${x}px, ${y}px)`;
		wrapper.style.setProperty('--radix-popper-transform-origin', '100% 0px');
	};
	place();
	const outside = (event: PointerEvent) => {
		const target = event.target as Node;
		if (!wrapper.contains(target) && !trigger?.contains(target)) close();
	};
	addEventListener('resize', place);
	addEventListener('scroll', place, true);
	document.addEventListener('pointerdown', outside, true);
	return () => {
		removeEventListener('resize', place);
		removeEventListener('scroll', place, true);
		document.removeEventListener('pointerdown', outside, true);
	};
};
