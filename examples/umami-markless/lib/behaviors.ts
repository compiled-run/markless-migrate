import { removeItem, setItem } from '@/lib/storage';

/** `/` opens the team someone was last in. */
export function rememberTeam(element: HTMLElement): void {
	const { team } = element.dataset;
	if (team) setItem('umami.last-team', team);
	else removeItem('umami.last-team');
}

/** A list or a panel closed by a press on nothing gives the focus back to its button; the kit does so on Escape only. */
export function giveFocusBack(root: HTMLElement): () => void {
	const closed = ({ target }: Event) =>
		requestAnimationFrame(() => {
			if (document.activeElement && document.activeElement !== document.body) return;
			const { id } = target as HTMLElement;
			document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
		});
	root.addEventListener('dismiss', closed, true);
	return () => root.removeEventListener('dismiss', closed, true);
}

/** Shows the fade and the arrow at an edge the menu can still be scrolled to. */
export function scrollHints(box: HTMLElement): () => void {
	const view = box.querySelector<HTMLElement>('[data-scroll-view]')!;
	const [up, down] = box.querySelectorAll<HTMLElement>('.scroll-hint');
	const update = () => {
		up!.toggleAttribute('data-visible', view.scrollTop > 1);
		down!.toggleAttribute('data-visible', view.scrollTop + view.clientHeight < view.scrollHeight - 1);
	};
	update();
	view.addEventListener('scroll', update, { passive: true });
	const observer = new ResizeObserver(update);
	observer.observe(view);
	if (view.firstElementChild) observer.observe(view.firstElementChild);
	return () => observer.disconnect();
}

export function scrollMenu(button: HTMLElement, direction: 1 | -1): void {
	const view = button.closest('.overlay-scroll-box')?.querySelector<HTMLElement>('[data-scroll-view]');
	const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
	view?.scrollBy({ top: direction * view.clientHeight * 0.75, behavior: still ? 'auto' : 'smooth' });
}

/** When a dialog opens, or a form in one is shown, the cursor goes to its first field (`[autofocus]`, or `field`). */
export const focusWhen =
	(open: boolean, field = '[autofocus]') =>
	(element: HTMLElement) => {
		const update = (now: boolean) => {
			if (now) requestAnimationFrame(() => element.querySelector<HTMLElement>(field)?.focus());
		};
		update(open);
		return { update };
	};

/** Tells an element (`opened`) each time what it is in opens, and when it is open from the start. */
export const onOpen = (open: boolean) => (element: HTMLElement) => {
	const update = (now: boolean) => {
		if (now) element.dispatchEvent(new CustomEvent('opened'));
	};
	update(open);
	return { update };
};

/** Tells an element (`followed`) what a value is once the page is awake, and each time it changes. */
export const follow = (first: string) => (element: HTMLElement) => {
	let last = '';
	const update = (next: string) => {
		if (next === last) return;
		last = next;
		element.dispatchEvent(new CustomEvent('followed', { detail: next }));
	};
	update(first);
	return { update };
};

/** Opens a popover beside the button that was pressed: on its right, or on its left where there is no room. */
export function openBeside(id: string, button: HTMLElement | undefined): void {
	const box = document.getElementById(id);
	if (!box || !button) return;
	box.showPopover();
	const place = () => {
		const { left, right, top, height } = button.getBoundingClientRect();
		const { offsetWidth, offsetHeight } = box;
		box.style.left = `${right + 8 + offsetWidth > innerWidth ? Math.max(8, left - 8 - offsetWidth) : right + 8}px`;
		box.style.top = `${Math.min(Math.max(8, top + height / 2 - offsetHeight / 2), innerHeight - offsetHeight - 8)}px`;
	};
	place();
	const observer = new ResizeObserver(place);
	observer.observe(box);
	box.addEventListener('toggle', (event) => (event as ToggleEvent).newState === 'closed' && observer.disconnect());
}

/** Tells an element (`escaped`) that Escape was pressed anywhere on the page. */
export const onEscape = (element: HTMLElement): (() => void) => {
	const tell = (event: KeyboardEvent) => event.key === 'Escape' && element.dispatchEvent(new CustomEvent('escaped'));
	document.addEventListener('keydown', tell);
	return () => document.removeEventListener('keydown', tell);
};
