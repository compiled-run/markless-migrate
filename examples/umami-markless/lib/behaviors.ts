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

const FIELDS = 'input:not([type=hidden]), textarea, button, a[href], [tabindex]:not([tabindex^="-"]), [role=listbox]';
/** The first thing in a dialog the keyboard can go to. */
const firstField = (element: HTMLElement) =>
	[...element.querySelectorAll<HTMLElement>(FIELDS)].find(
		(one) => one.tabIndex >= 0 && !(one as HTMLButtonElement).disabled && one.checkVisibility(),
	);

/**
 * An open dialog has the keyboard: its first field, or the dialog itself. Closed, it gives it back to what had it before.
 */
export const dialogFocus = (open: boolean) => (element: HTMLElement) => {
	let before: HTMLElement | null = null;
	// Opening takes the keyboard from the page before this hears of it, so what had it last is remembered
	let last: HTMLElement | null = null;
	const remember = (event: FocusEvent) => {
		if (!element.closest('[role=dialog]')?.contains(event.target as Node)) last = event.target as HTMLElement;
	};
	document.addEventListener('focusin', remember);
	const update = (now: boolean) => {
		if (now) {
			const at = document.activeElement as HTMLElement | null;
			before = at && at !== document.body ? at : last;
			requestAnimationFrame(() => {
				const box = element.closest<HTMLElement>('[role=dialog]');
				(element.querySelector<HTMLElement>('[autofocus]') ?? firstField(element) ?? box)?.focus({
					preventScroll: true,
				});
			});
			return;
		}
		const opener = before;
		before = null;
		requestAnimationFrame(() => {
			const at = document.activeElement;
			if (opener?.isConnected && (!at || at === document.body || element.closest('[role=dialog]')?.contains(at)))
				opener.focus({ preventScroll: true });
		});
	};
	if (open) update(true);
	return { update, destroy: () => document.removeEventListener('focusin', remember) };
};

/** A press that begins and ends beside the dialog, on the dark behind it, says so (`beside`). */
export const besidePress = (back: HTMLElement) => {
	let began = false;
	const down = (event: PointerEvent) => {
		began = event.target === back && event.button === 0;
	};
	const up = (event: PointerEvent) => {
		if (began && event.target === back) back.dispatchEvent(new CustomEvent('beside'));
		began = false;
	};
	back.addEventListener('pointerdown', down);
	back.addEventListener('pointerup', up);
	return () => {
		back.removeEventListener('pointerdown', down);
		back.removeEventListener('pointerup', up);
	};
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
	const update = (given: string | undefined) => {
		// Not there yet when the page wakes (umami-LOG.md, 60)
		const next = given ?? '';
		if (next === last) return;
		last = next;
		element.dispatchEvent(new CustomEvent('followed', { detail: next }));
	};
	update(first);
	return { update };
};

/** Tells an element (`settled`) that the page's answer is about what its field holds, or that nobody is typing in it. */
export const onSettled = (_text: string) => (element: HTMLElement) => {
	const settled = () => element.dispatchEvent(new CustomEvent('settled'));
	window.addEventListener('popstate', settled);
	return {
		update(text: string) {
			const field = element.querySelector('input');
			if (field?.value === text || document.activeElement !== field) settled();
		},
		destroy: () => window.removeEventListener('popstate', settled),
	};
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
