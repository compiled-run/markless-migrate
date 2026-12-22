// What Base UI does as a popup opens and closes, for the port's popups: portals (`data-base-ui-portal`) that an `@if`
// puts into the page while they are open, or, where they cannot be one, that stay and are shown by `hidden`.
//  - opening: the popup is placed against its trigger before the first paint, so its opening animation starts there;
//  - closing: the popup stays on screen as `data-closed` until the closing animation of the kit's classes is over (one
//    already out of the page, as a copy at the end of the body), and
//    the focus goes back to what had it before;
//  - open: the trigger says so (`aria-expanded`, `data-popup-open`, `data-pressed`), the page does not scroll under a
//    menu, a select or a dialog, and what is behind a dialog is hidden from assistive technology.
const PORTAL = '[data-base-ui-portal]';

/** How long a popup may take to come (its code is fetched the first time), in ms. */
const PATIENCE = 10_000;
/** Popups asked to open and not placed yet. */
const waiting = new Set<() => boolean>();
/** The trigger each open popup was placed against. */
const triggers = new WeakMap<Element, HTMLElement>();
const placeWaiting = () => {
	for (const place of waiting) if (place()) waiting.delete(place);
};

/**
 * Base UI's positioner (Floating UI): places the positioner with id `positioner` against the element with id `anchor`,
 * on `side` with `align`, `offset` px away, writing the inline style Base UI writes (absolute, translate, the
 * --available-* and --anchor-* variables, --transform-origin), and focuses the popup in it. Called from the handler
 * that opens it; done once the page shows the popup.
 */
export function placePopup(anchor: string, positioner: string, side: 'bottom' | 'top' | 'right' | 'left' = 'bottom', align: 'start' | 'center' | 'end' = 'start', offset = 4): void {
	const place = (): boolean => {
		const target = document.getElementById(anchor);
		const el = document.getElementById(positioner);
		if (!target || !el) return false;
		const popup = (el.querySelector('[role=menu],[role=dialog],[role=listbox],[data-slot$=content]') ?? el) as HTMLElement;
		if (!popup.getClientRects().length) return false;
		// Measured with no transition: the kit's `transition` would run the origin from where it was before.
		popup.style.transition = 'none';
		const a = target.getBoundingClientRect();
		// Off the page's flow before it is measured: in it, the popup is as wide as what holds it, and would be moved to
		// the left edge to fit.
		el.setAttribute('style', `position: absolute; top: 0px; left: 0px; width: max-content; --anchor-width: ${Math.round(a.width)}px;`);
		// The size without the opening animation's scale, which has begun.
		const p = { width: popup.offsetWidth, height: popup.offsetHeight };
		const vw = document.documentElement.clientWidth;
		const vh = document.documentElement.clientHeight;
		let x = align === 'start' ? a.left : align === 'end' ? a.right - p.width : a.left + a.width / 2 - p.width / 2;
		let y = side === 'bottom' ? a.bottom + offset : side === 'top' ? a.top - offset - p.height : a.top;
		if (side === 'right') x = a.right + offset;
		if (side === 'left') x = a.left - offset - p.width;
		x = Math.max(5, Math.min(x, vw - p.width - 5));
		const availableHeight = side === 'bottom' ? vh - a.bottom - offset - 5 : side === 'top' ? a.top - offset - 5 : vh - 10;
		const originX = align === 'end' ? '100%' : align === 'start' ? '0px' : '50%';
		const originY = side === 'bottom' ? `-${offset}px` : side === 'top' ? `calc(100% + ${offset}px)` : '0px';
		// From the positioner's containing block: the page, unless its portal is lifted over a drawer.
		const parent = el.offsetParent;
		const from = parent && parent !== document.body ? parent.getBoundingClientRect() : { left: -scrollX, top: -scrollY };
		el.setAttribute('style', `position: absolute; top: 0px; left: 0px; --available-width: ${vw - 10}px; --available-height: ${Math.round(availableHeight)}px; --anchor-width: ${Math.round(a.width)}px; --anchor-height: ${Math.round(a.height)}px; --transform-origin: ${originX} ${originY}; transform: translate(${Math.round(x - from.left)}px, ${Math.round(y - from.top)}px);`);
		void popup.offsetWidth;
		popup.style.removeProperty('transition');
		const portal = el.closest(PORTAL);
		if (portal) triggers.set(portal, target);
		// Written here too: a trigger in a list's row cannot follow the state of its component (Markless keeps a row's
		// expressions as first drawn).
		target.setAttribute('aria-expanded', 'true');
		for (const el of openMarks(target)) el.setAttribute('data-popup-open', '');
		target.setAttribute('data-pressed', '');
		// A select opens on its chosen option, any other popup on itself.
		const chosen = popup.matches('[data-slot="select-content"]') ? popup.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') : null;
		if (!popup.contains(document.activeElement)) (chosen ?? popup).focus({ preventScroll: true });
		return true;
	};
	waiting.add(place);
	// The observer places it as it comes into the page: the first time, once its code is there. This is for a popup that
	// was in the page already, and gives up on one that never comes.
	const until = performance.now() + PATIENCE;
	const look = () => {
		if (!waiting.has(place)) return;
		if (place() || performance.now() > until) waiting.delete(place);
		else requestAnimationFrame(look);
	};
	requestAnimationFrame(look);
}

/** What says a popup is open: its trigger and, on a select, the icon in it. */
const openMarks = (trigger: HTMLElement): Element[] => [trigger, ...(trigger.matches('[data-slot="select-trigger"]') ? trigger.querySelectorAll(':scope > span[aria-hidden="true"]') : [])];

const MODAL = '[data-slot="dialog-content"], [data-slot="drawer-popup"], [data-slot="sheet-content"]';
/** Popups that come and go by a transition from and to the edge (ui/drawer.tsx, ui/sheet.tsx). */
const SLIDES = '[data-slot="drawer-popup"], [data-slot="sheet-content"]';
const LOCKS = `${MODAL}, [data-slot="dropdown-menu-content"], [data-slot="select-content"]`;
const isOpen = (el: Element) => el.getClientRects().length > 0 && !el.closest('[data-closed]');
let hidden: Element[] = [];

/** Locks the page's scroll and hides what is behind the last open dialog, as the popups shown now ask for. */
function settlePage(): void {
	document.body.style.overflow = [...document.querySelectorAll(LOCKS)].some((el) => isOpen(el) && !el.closest('[data-modal="false"]')) ? 'hidden' : '';
	const dialog = [...document.querySelectorAll(MODAL)].filter(isOpen).at(-1);
	const behind: Element[] = [];
	const portal = dialog?.closest(PORTAL);
	// Everything beside the way to the dialog, but the notifications.
	const hide = (el: Element) => {
		if (el.matches('script, style, [data-atomic-toaster]') || el.contains(portal!)) return;
		if (el.querySelector('[data-atomic-toaster]')) for (const child of el.children) hide(child);
		else behind.push(el);
	};
	for (let at: Element | null | undefined = portal; at && at !== document.body; at = at.parentElement) for (const other of at.parentElement!.children) if (other !== at) hide(other);
	for (const el of hidden) if (!behind.includes(el)) el.removeAttribute('aria-hidden');
	hidden = behind.filter((el) => hidden.includes(el) || !el.hasAttribute('aria-hidden'));
	for (const el of hidden) el.setAttribute('aria-hidden', 'true');
}

/** Focuses `selector` once a popup just asked to open shows it (its component is put into the page a little later). */
export function focusSoon(selector: string): void {
	const until = performance.now() + PATIENCE;
	const look = () => {
		const el = document.querySelector<HTMLElement>(selector);
		if (el?.getClientRects().length) el.focus({ preventScroll: true });
		else if (performance.now() < until) requestAnimationFrame(look);
	};
	requestAnimationFrame(look);
}

/** A dialog takes the focus as it opens, its first control, unless its own code has put it somewhere in it by then. */
function focusInside(portal: HTMLElement, first?: HTMLElement | null): void {
	let frames = 4;
	const look = () => {
		if (!portal.isConnected || portal.contains(document.activeElement)) return;
		if (frames--) return void requestAnimationFrame(look);
		const dialog = [...portal.querySelectorAll<HTMLElement>(MODAL)].find(isOpen);
		first ??= dialog && [...dialog.querySelectorAll<HTMLElement>('a[href], button, input:not([type="hidden"]), textarea, select, [tabindex="0"]')].find((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0);
		(first ?? dialog)?.focus({ preventScroll: true });
	};
	requestAnimationFrame(look);
}

export const popups = (_el: HTMLElement) => {
	/** Portals on their way out, with what puts them back as they were. */
	const closing = new Map<HTMLElement, () => void>();
	const openers = new WeakMap<HTMLElement, Element | null>();
	/** The trigger no longer says it is open, and the focus goes back to it if it was in the popup. */
	const leave = (portal: HTMLElement) => {
		const trigger = triggers.get(portal);
		triggers.delete(portal);
		trigger?.setAttribute('aria-expanded', 'false');
		if (trigger) for (const el of openMarks(trigger)) el.removeAttribute('data-popup-open');
		trigger?.removeAttribute('data-pressed');
		const opener = openers.get(portal);
		const focused = document.activeElement;
		if (opener instanceof HTMLElement && opener.isConnected && (!focused || focused === document.body || portal.contains(focused))) opener.focus({ preventScroll: true });
	};
	/** A popup an `@if` took out of the page leaves as a copy at the end of the body, where the original has its popups. */
	const leavers = new Set<HTMLElement>();
	const playExit = (portal: HTMLElement) => {
		const copy = portal.cloneNode(true) as HTMLElement;
		const parts = [...copy.querySelectorAll<HTMLElement>('[data-open]')];
		if (!parts.length) return;
		const typed = portal.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea');
		copy.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input, textarea').forEach((field, i) => {
			if (field.type !== 'file') field.value = typed[i]!.value;
			field.removeAttribute('name');
		});
		copy.style.setProperty('pointer-events', 'none');
		// A drawer leaves by a transition, which needs a place to start from; the others by an animation of their own.
		const slides = copy.querySelector(SLIDES) !== null;
		const ending = () => {
			for (const part of parts) {
				part.removeAttribute('data-open');
				part.setAttribute('data-closed', '');
				part.setAttribute('data-ending-style', '');
			}
		};
		if (!slides) ending();
		leavers.add(copy);
		document.body.append(copy);
		if (slides) {
			void copy.offsetWidth;
			ending();
		}
		const running = parts.flatMap((part) => part.getAnimations());
		void Promise.allSettled(running.map((a) => a.finished)).then(() => {
			copy.remove();
			leavers.delete(copy);
		});
	};
	/** A popup an `@if` put into the page. */
	const enter = (portal: HTMLElement) => {
		openers.set(portal, document.activeElement);
		if (portal.querySelector(MODAL)) focusInside(portal);
		// The phone's filter sheet, drawn again with the list behind it, was open already.
		if (!portal.querySelector(SLIDES) || portal.hasAttribute('data-reopened')) return;
		const parts = [...portal.querySelectorAll<HTMLElement>('[data-open]')];
		for (const part of parts) part.setAttribute('data-starting-style', '');
		void portal.offsetWidth;
		for (const part of parts) part.removeAttribute('data-starting-style');
	};
	const close = (portal: HTMLElement) => {
		leave(portal);
		const parts = [...portal.querySelectorAll<HTMLElement>('[data-open]')];
		if (!parts.length || closing.has(portal)) return;
		portal.style.setProperty('display', 'block', 'important');
		portal.style.setProperty('pointer-events', 'none');
		for (const part of parts) {
			part.removeAttribute('data-open');
			part.setAttribute('data-closed', '');
			part.setAttribute('data-ending-style', '');
		}
		const done = () => {
			if (closing.get(portal) !== done) return;
			closing.delete(portal);
			portal.style.removeProperty('display');
			portal.style.removeProperty('pointer-events');
			for (const part of parts) {
				part.removeAttribute('data-closed');
				part.removeAttribute('data-ending-style');
				part.setAttribute('data-open', '');
			}
		};
		closing.set(portal, done);
		const running = parts.flatMap((part) => part.getAnimations());
		void Promise.allSettled(running.map((a) => a.finished)).then(done);
	};
	const observer = new MutationObserver((changes) => {
		let popupsChanged = false;
		for (const { type, target, oldValue, addedNodes, removedNodes } of changes) {
			if (type === 'childList') {
				for (const node of addedNodes) if (node instanceof HTMLElement && node.matches(PORTAL) && !leavers.has(node)) enter(node);
				// Only a popup taken out by itself: one that goes with its page goes at once.
				for (const node of removedNodes)
					if (node instanceof HTMLElement && node.matches(PORTAL) && !leavers.has(node) && !node.isConnected && !node.hidden) {
						leave(node);
						playExit(node);
					}
				popupsChanged ||= [...addedNodes, ...removedNodes].some((n) => n instanceof Element && (n.matches(PORTAL) || n.querySelector(PORTAL) !== null));
				continue;
			}
			const portal = target as HTMLElement;
			if (!portal.matches(PORTAL)) continue;
			popupsChanged = true;
			if (portal.hidden) {
				if (oldValue === null) close(portal);
			} else {
				closing.get(portal)?.();
				if (oldValue !== null) openers.set(portal, document.activeElement);
			}
		}
		if (waiting.size) placeWaiting();
		if (popupsChanged) settlePage();
	});
	// Escape closes the last open dialog before the focus has reached it, too.
	const escape = (event: KeyboardEvent) => {
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		const dialog = [...document.querySelectorAll<HTMLElement>(MODAL)].filter(isOpen).at(-1);
		if (dialog && !dialog.contains(event.target as Node) && !(event.target as Element).closest?.(PORTAL)) dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: false }));
	};
	document.addEventListener('keydown', escape);
	// A page that comes with its dialog open (a deal's address): the page behind is hidden, the focus goes in.
	const open = [...document.querySelectorAll<HTMLElement>(PORTAL)].filter((portal) => portal.querySelector(MODAL) && portal.getClientRects().length + (portal.querySelector(MODAL)?.getClientRects().length ?? 0)).at(-1);
	if (open) {
		settlePage();
		// The original's deal dialogs come before their company's link, and focus the button after it.
		focusInside(open, open.querySelector<HTMLElement>('[data-load-focus]'));
	}
	observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['hidden'] });
	return () => {
		observer.disconnect();
		document.removeEventListener('keydown', escape);
		document.body.style.overflow = '';
		for (const el of hidden) el.removeAttribute('aria-hidden');
		hidden = [];
		for (const done of [...closing.values()]) done();
		for (const copy of leavers) copy.remove();
	};
};
