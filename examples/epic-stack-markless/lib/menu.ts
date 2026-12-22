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
	// Radix chooses the focused item on Space too; a link answers only Enter by itself.
	if (event.key === ' ') {
		event.preventDefault();
		list[index]?.click();
		return;
	}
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

/** Radix's modal menu: while it is open the page behind it takes no pointer; given back as the menu starts to close. */
export const blockPage = (blocked: boolean) => (document.body.style.pointerEvents = blocked ? 'none' : '');

/** Radix's modal menu: from opening until its exit animation ends, the rest of the page is hidden from assistive technology and does not scroll. */
function isolate(wrapper: HTMLElement) {
	const hidden = Array.from(document.body.children).filter(
		(el) => el !== wrapper && !['SCRIPT', 'MARKLESS-ROUTE-ANNOUNCER'].includes(el.tagName) && !el.hasAttribute('aria-live') && el.getAttribute('aria-hidden') !== 'true',
	);
	for (const el of hidden) el.setAttribute('aria-hidden', 'true');
	const scrollbar = innerWidth - document.documentElement.clientWidth;
	document.body.setAttribute('data-scroll-locked', '1');
	if (scrollbar > 0) document.body.style.marginRight = `${scrollbar}px`;
	const still = (event: Event) => {
		if (!wrapper.contains(event.target as Node)) event.preventDefault();
	};
	document.addEventListener('wheel', still, { passive: false });
	document.addEventListener('touchmove', still, { passive: false });
	return () => {
		for (const el of hidden) el.removeAttribute('aria-hidden');
		document.body.removeAttribute('data-scroll-locked');
		document.body.style.marginRight = '';
		document.removeEventListener('wheel', still);
		document.removeEventListener('touchmove', still);
	};
}

export const placeMenu = (wrapper: HTMLElement, trigger: HTMLElement | undefined, close: () => void) => {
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
	blockPage(true);
	const release = isolate(wrapper);
	const outside = (event: PointerEvent) => {
		const target = event.target as Node;
		if (!wrapper.contains(target) && !trigger?.contains(target)) close();
	};
	addEventListener('resize', place);
	addEventListener('scroll', place, true);
	document.addEventListener('pointerdown', outside, true);
	return () => {
		blockPage(false);
		release();
		removeEventListener('resize', place);
		removeEventListener('scroll', place, true);
		document.removeEventListener('pointerdown', outside, true);
	};
};

/** The menu goes on closing over the page its item leads to, as the original's: a copy no one can use plays the exit. */
export function leaveMenu(item: Element) {
	const wrapper = item.closest<HTMLElement>('[data-radix-popper-content-wrapper]');
	if (!wrapper) return;
	const copy = wrapper.cloneNode(true) as HTMLElement;
	copy.setAttribute('aria-hidden', 'true');
	copy.inert = true;
	for (const el of copy.querySelectorAll('[id]')) el.removeAttribute('id');
	const menu = copy.firstElementChild as HTMLElement;
	menu.removeAttribute('role');
	menu.dataset.state = 'closed';
	const gone = () => copy.remove();
	menu.addEventListener('animationend', gone, { once: true });
	setTimeout(gone, 400);
	// Seen through, not hidden: hiding it would drop the focus its item holds.
	wrapper.style.opacity = '0';
	// Beside the body: the router puts in the next page's body while the copy still plays.
	document.documentElement.append(copy);
}
