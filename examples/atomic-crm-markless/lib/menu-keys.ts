// Base UI's keyboard for menus, selects, ticks and radio groups, for every one on the page (behaviour on the layouts' root). A trigger
// pressed with Enter, Space or ArrowDown opens with its first item focused (a select: its chosen one), ArrowUp with the
// last; inside, the arrows go round (in a select they end), Home and End jump, letters find an item, Enter and Space choose it. Opening
// and closing stay with each menu's own handlers, the focus going back to the trigger with lib/popups.ts.
const TRIGGER = '[data-slot="dropdown-menu-trigger"], [data-slot="select-trigger"]';
const POPUP = '[data-slot="dropdown-menu-content"], [data-slot="select-content"]';
const ITEM = '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"]';

const shown = (el: HTMLElement) => el.getClientRects().length > 0;
const itemsOf = (popup: HTMLElement) => [...popup.querySelectorAll<HTMLElement>(ITEM)].filter((i) => shown(i) && i.hasAttribute('tabindex') && i.getAttribute('aria-disabled') !== 'true');

export const menuKeys = (_el: HTMLElement) => {
	let typed = '';
	let clear: ReturnType<typeof setTimeout> | undefined;
	const focusItem = (which: 'first' | 'last') => {
		const until = performance.now() + 10_000;
		const look = () => {
			const popup = [...document.querySelectorAll<HTMLElement>(POPUP)].find((popup) => shown(popup) && !popup.hasAttribute('data-closed'));
			const items = popup ? itemsOf(popup) : [];
			if (items.length) (items.find((i) => i.getAttribute('aria-selected') === 'true') ?? items.at(which === 'last' ? -1 : 0)!).focus();
			else if (performance.now() < until) requestAnimationFrame(look);
		};
		// After the menu's own opening has placed and focused it.
		requestAnimationFrame(() => requestAnimationFrame(look));
	};
	const click = (event: MouseEvent) => {
		const on = (event.target as Element).closest<HTMLElement>(TRIGGER);
		if (!on) return;
		if (event.detail === 0 && on.getAttribute('aria-expanded') !== 'true') focusItem(opening);
		opening = 'first';
	};
	let opening: 'first' | 'last' = 'first';
	const key = (event: KeyboardEvent) => {
		const target = event.target as HTMLElement;
		const on = target.closest<HTMLElement>(TRIGGER);
		if (on) {
			// Its list is open, and the focus back on it: the arrows go into the list.
			if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && on.getAttribute('aria-expanded') === 'true') {
				event.preventDefault();
				const popup = [...document.querySelectorAll<HTMLElement>(POPUP)].find((popup) => shown(popup) && !popup.hasAttribute('data-closed'));
				if (popup) itemsOf(popup).at(event.key === 'ArrowUp' ? -1 : 0)?.focus();
				return;
			}
			if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && on.getAttribute('aria-expanded') !== 'true') {
				event.preventDefault();
				opening = event.key === 'ArrowUp' ? 'last' : 'first';
				on.click();
			}
			return;
		}
		const box = target.closest<HTMLElement>('[role="checkbox"], [role="switch"]');
		if (box && !box.matches('input, button') && (event.key === ' ' || event.key === 'Enter')) {
			// Base UI's: the space bar toggles; Enter does a switch only, and sends no form.
			event.preventDefault();
			if (event.key === ' ' || box.getAttribute('role') === 'switch') box.click();
			return;
		}
		const radio = target.closest<HTMLElement>('[role="radio"]');
		if (radio && !radio.matches('input, button') && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
			// Base UI's radio group: an arrow goes to the next one, round, and takes it.
			const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
			if (step === undefined && event.key !== ' ' && event.key !== 'Enter') return;
			event.preventDefault();
			const radios = [...radio.closest('[role="radiogroup"]')!.querySelectorAll<HTMLElement>('[role="radio"]')];
			const to = step === undefined ? radio : radios[(radios.indexOf(radio) + step + radios.length) % radios.length]!;
			if (event.key === 'Enter') return;
			to.focus();
			to.click();
			return;
		}
		const popup = target.closest<HTMLElement>(POPUP);
		if (!popup) return;
		const items = itemsOf(popup);
		const at = items.indexOf(target.closest<HTMLElement>(ITEM)!);
		const list = popup.matches('[data-slot="select-content"]');
		// As far into view as it takes, no more: a browser that focuses an item scrolls on to the end of the list.
		const reach = (item: HTMLElement | undefined) => {
			item?.focus({ preventScroll: true });
			item?.scrollIntoView({ block: 'nearest' });
		};
		const go = (i: number) => {
			event.preventDefault();
			// A menu goes round, a list ends.
			if (list && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) i = Math.max(0, Math.min(i, items.length - 1));
			reach(items[(i + items.length) % items.length]);
		};
		if (event.key === 'ArrowDown') go(at + 1);
		else if (event.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
		else if (event.key === 'Home') go(0);
		else if (event.key === 'End') go(-1);
		else if ((event.key === 'Enter' || (event.key === ' ' && !typed)) && at >= 0) {
			event.preventDefault();
			items[at]!.click();
		} else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
			typed += event.key.toLowerCase();
			clearTimeout(clear);
			clear = setTimeout(() => (typed = ''), 750);
			const from = typed.length > 1 ? at : at + 1;
			const order = items.map((_, i) => items[(Math.max(from, 0) + i) % items.length]!);
			const found = order.find((i) => (i.textContent ?? '').trim().toLowerCase().startsWith(typed));
			// Letters that find nothing are forgotten: the next one begins anew.
			if (found) reach(found);
			else typed = '';
		}
	};
	// Base UI's highlight: on the item with the focus, which the pointer brings with it.
	const highlight = (event: Event) => {
		const item = (event.target as Element).closest?.<HTMLElement>(ITEM);
		for (const other of document.querySelectorAll('[data-highlighted]')) if (other !== item) other.removeAttribute('data-highlighted');
		if (item?.closest(POPUP) && document.activeElement === item) item.setAttribute('data-highlighted', '');
		// In a select the tab key has one way in, the option last on.
		if (item?.matches('[data-slot="select-item"]')) for (const option of item.parentElement!.children) option.setAttribute('tabindex', option === item ? '0' : '-1');
	};
	/** The item the pointer brought the focus to: as it leaves, the focus goes to the list and nothing is highlighted. */
	let pointed: HTMLElement | undefined;
	const point = (event: PointerEvent) => {
		if (event.pointerType === 'touch') return;
		const item = (event.target as Element).closest<HTMLElement>(ITEM);
		const popup = item?.closest<HTMLElement>(POPUP);
		if (item && popup) {
			if (document.activeElement !== item) item.focus({ preventScroll: true });
			pointed = item;
		} else if (pointed) {
			if (document.activeElement === pointed) pointed.closest<HTMLElement>(POPUP)?.focus({ preventScroll: true });
			pointed = undefined;
		}
	};
	document.addEventListener('focusin', highlight);
	document.addEventListener('pointermove', point);
	document.addEventListener('click', click, true);
	document.addEventListener('keydown', key);
	return () => {
		clearTimeout(clear);
		document.removeEventListener('focusin', highlight);
		document.removeEventListener('pointermove', point);
		document.removeEventListener('click', click, true);
		document.removeEventListener('keydown', key);
	};
};
