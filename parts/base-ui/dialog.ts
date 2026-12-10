import { markOthers } from './mark-others.ts';
import { acquireScrollLock, closePopup, releaseLoadedLock, isOpen, openPopup, popupOf, setTrigger, top, type Popup } from './popup.ts';
import { enter, exit } from './transition.ts';
import { announceOpen, followOpen, followsOpen } from '../open-state.ts';
import { closestTrigger, layerKey, layersFor } from '../reveal.ts';

// The swipe runs only on an open drawer: imported when one opens, so a page's load neither runs nor compiles it.
let swipeModule: Promise<typeof import('./drawer-swipe.ts')> | undefined;
const drawerSwipe = () => (swipeModule ??= import('./drawer-swipe.ts'));

// Base UI Dialog, AlertDialog and Drawer: a press on the trigger opens the popup with its backdrop, focus moves to the
// first tabbable element inside (a drawer's popup itself); a modal one keeps Tab inside, hides the page behind from
// assistive technology and stops it scrolling; Escape, a Close part and (not for an alert dialog) a press on the
// backdrop close it, focus back on the trigger.
const TRIGGER = '[data-base-ui-click-trigger][aria-haspopup="dialog"]';
// A plain button a page opens its dialog from (open state set on click, no ARIA) has the layer under its key.
const triggerOf = (target: Element) => target.closest<HTMLElement>(TRIGGER) ?? closestTrigger(target, '[data-mm-key]:not([aria-haspopup]):not([data-state])', (slot) => /(dialog|sheet|drawer)-trigger$/.test(slot));
// data-mm-part: a Close the source renders through its child (render), which gives the element its own data-slot.
const CLOSE = '[data-slot$="dialog-close"], [data-slot="sheet-close"], [data-slot="drawer-close"], [data-slot$="dialog-cancel"], [data-mm-part$="dialog-close"], [data-mm-part="drawer-close"]';
const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

const undo = new WeakMap<Popup, () => void>();
// Popover.Trigger renders Dialog.Trigger's markup; a popover's portal holds its Positioner (role=presentation, data-side).
const opensPopover = (key: string) => layersFor(key).some((n) => n.hasAttribute('data-base-ui-portal') && n.querySelector(':scope > [role="presentation"][data-side]'));

// Chrome makes a scroll container with nothing focusable inside a Tab stop, so it can be where Tab leaves the popup.
const scroller = (el: HTMLElement) => {
	const { overflowX, overflowY } = getComputedStyle(el);
	return /auto|scroll/.test(overflowX + overflowY) && (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth) && !el.querySelector(TABBABLE);
};
const tabbables = (root: HTMLElement, scrollers = true) => [...root.querySelectorAll<HTMLElement>(scrollers ? '*' : TABBABLE)].filter((el) => (el.matches(TABBABLE) || scroller(el)) && !el.closest('[hidden], [inert]') && !el.matches(':disabled') && !el.hasAttribute('data-base-ui-focus-guard') && el.getClientRects().length > 0);

function close(p: Popup, returnFocus = true, own = true): void {
	if (own) announceOpen(p.trigger, false);
	undo.get(p)?.();
	// onOpenChange(false): the page's own state about the dialog (a field it clears) hears it closing.
	p.popup.dispatchEvent(new CustomEvent('mmclose', { bubbles: true }));
	const overlay = p.portal.querySelector<HTMLElement>('[data-slot$="overlay"], [data-slot$="backdrop"]');
	if (overlay) exit(overlay, [], () => {});
	closePopup(p, returnFocus);
}

function open(trigger: HTMLElement, { shown, rendered, key = trigger.id || layerKey(trigger) }: { readonly shown?: HTMLElement; readonly rendered?: HTMLElement; readonly key?: string } = {}): Popup | undefined {
	const p = openPopup(trigger, { popupSelector: '[role="dialog"], [role="alertdialog"]', onDismiss: (x) => close(x), outsidePress: false, anchored: false, key: shown ? `shown:${shown.id || 'dialog'}` : rendered ? `rendered:${rendered.id}` : key, portal: shown ?? rendered, shown: Boolean(shown) });
	if (!p) return undefined;
	const alert = p.popup.getAttribute('role') === 'alertdialog';
	// disablePointerDismissal (convert reads it per instance; always set for an alert dialog): no outside-press or focus-out close.
	const dismissible = !alert && trigger.getAttribute('data-mm-disable-pointer-dismissal') !== 'true';
	// DialogPortal renders its InternalBackdrop only for modal={true}: the page behind is then inert and does not scroll.
	const modal = Boolean(p.portal.querySelector(':scope > [role="presentation"][data-base-ui-inert]:not([data-slot])'));
	const overlay = p.portal.querySelector<HTMLElement>('[data-slot$="overlay"], [data-slot$="backdrop"]');
	if (overlay && !shown) enter(overlay);
	// Open at load, the page came with the marks markOthers left on everything else; they are taken again, so they go on close.
	if (shown) for (const el of document.querySelectorAll('[data-base-ui-inert]')) if (!p.portal.contains(el)) {
		el.removeAttribute('data-base-ui-inert');
		el.removeAttribute('aria-hidden');
		el.removeAttribute('inert');
	}
	const others = modal ? markOthers([p.portal]) : () => {};
	// Open at load, the page came with the scroll lock's writes too: they are taken again, so they go on close.
	if (shown && modal) releaseLoadedLock();
	const unlock = modal ? acquireScrollLock() : () => {};
	const onKey = (event: KeyboardEvent) => {
		if (event.key !== 'Tab') return;
		const list = tabbables(p.popup);
		if (!modal) {
			// FloatingPortal's focus guards: out past the last element to what follows the trigger, back past the first to it.
			const at = document.activeElement;
			if (!at || !p.popup.contains(at) || (event.shiftKey ? at !== list[0] && at !== p.popup : list.length && at !== list[list.length - 1])) return;
			event.preventDefault();
			if (event.shiftKey) trigger.focus();
			else {
				(tabbables(document.body, false).find((el) => !p.portal.contains(el) && Boolean(trigger.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) ?? trigger).focus();
				if (dismissible) close(p, false);
			}
			return;
		}
		if (!list.length) {
			event.preventDefault();
			p.popup.focus({ preventScroll: true });
			return;
		}
		// The guards act only where Tab would leave the popup, and wrap to the tabbable content's ends, never a scroller.
		const content = tabbables(p.popup, false);
		const at = document.activeElement;
		if (event.shiftKey && (at === list[0] || at === p.popup || !p.popup.contains(at))) {
			event.preventDefault();
			(content[content.length - 1] ?? list[list.length - 1]!).focus();
		} else if (!event.shiftKey && (at === list[list.length - 1] || !p.popup.contains(at))) {
			event.preventDefault();
			(content[0] ?? list[0]!).focus();
		}
	};
	// A press on the backdrop, or anywhere outside a non-modal one, closes it.
	const onPress = (event: PointerEvent) => {
		const target = event.target as Node | null;
		// A popup opened on top of it (a select inside a drawer) is part of its floating tree: its own press handling answers.
		if (!dismissible || !target || p.popup.contains(target) || trigger.contains(target) || top() !== p) return;
		close(p);
	};
	document.addEventListener('keydown', onKey, true);
	const timer = setTimeout(() => document.addEventListener('pointerdown', onPress, true), 0);
	// A drawer's popup (data-swipe-direction) is swiped away from its Drawer.Viewport, the portal's child holding it.
	const viewport = [...p.portal.children].find((el): el is HTMLElement => el instanceof HTMLElement && el.contains(p.popup)) ?? p.popup;
	let unswipe = () => {};
	if (p.popup.hasAttribute('data-swipe-direction')) {
		let closed = false;
		unswipe = () => void (closed = true);
		void drawerSwipe().then(({ installDrawerSwipe }) => {
			if (!closed) unswipe = installDrawerSwipe(p.popup, viewport, overlay, () => close(p));
		});
	}
	undo.set(p, () => {
		clearTimeout(timer);
		unswipe();
		document.removeEventListener('keydown', onKey, true);
		document.removeEventListener('pointerdown', onPress, true);
		others();
		unlock();
	});
	// DrawerPopup's initialFocus is the popup itself, DialogPopup's its first tabbable element: read after every write above, so opening recalculates style once.
	const initial = shown ? undefined : p.popup.hasAttribute('data-swipe-direction') ? p.popup : (tabbables(p.popup, false)[0] ?? p.popup);
	initial?.focus({ preventScroll: true });
	return p;
}

const keyOf = (trigger: HTMLElement) => trigger.id || layerKey(trigger);
const portalOf = (key: string) => layersFor(key).some((n) => n.hasAttribute('data-base-ui-portal'));
const openedFrom = (trigger: HTMLElement) => [...document.querySelectorAll('[data-base-ui-portal]')].map((n) => popupOf(n)).find((x) => x?.trigger === trigger);

// The app's state, once written, opens or closes the dialog; a press on its opener is the app's to answer.
function sync(opener: HTMLElement, want: boolean): void {
	const key = keyOf(opener);
	if (!key || !portalOf(key) || want === isOpen(key)) return;
	if (want) open(opener);
	else {
		const p = openedFrom(opener);
		if (p && undo.has(p)) close(p, true, false);
	}
}

export function click(target: Element): boolean {
	const trigger = triggerOf(target);
	if (trigger && followsOpen(trigger) && portalOf(keyOf(trigger))) {
		followOpen(sync);
		return true;
	}
	if (trigger) {
		if (trigger.matches(TRIGGER) && opensPopover(trigger.id || layerKey(trigger))) return false;
		const p = [...document.querySelectorAll('[data-base-ui-portal]')].map((n) => popupOf(n)).find((x) => x?.trigger === trigger);
		// useClick toggles: a press on the trigger of an open dialog (only reachable when it is not modal) closes it.
		if (p) close(p);
		// A plain button whose layer is no Base UI portal (a Radix dialog's) is another port's.
		else if (!open(trigger) && !trigger.matches(TRIGGER)) return false;
		return true;
	}
	const closer = target.closest(CLOSE);
	if (closer) adoptShown();
	const p = closer && popupOf(closer);
	if (!p || !undo.has(p)) return false;
	close(p);
	return true;
}

/**
 * A dialog a site component renders itself (its portal in the page, hidden until used) and opens through its open prop,
 * from a plain button that is no Dialog.Trigger: no element carries open state for it, and focus goes back where it was.
 */
export function openRendered(portal: HTMLElement): boolean {
	return Boolean(open(focusReturn(), { rendered: portal }));
}

export function closeRendered(portal: HTMLElement): void {
	const p = popupOf(portal);
	if (p && undo.has(p)) close(p);
}

/**
 * A dialog the page shows open when it loads (a welcome dialog its state opened on mount) is taken as open, so its Close,
 * Escape and backdrop close it. One a state kept from an earlier visit hides before the page runs (data-mm-unless) is
 * not; the marks markOthers left on the page for it are the page's, bound to that state.
 */
function adoptShown(): void {
	for (const portal of document.querySelectorAll<HTMLElement>('[data-base-ui-portal]:not([hidden])')) {
		if (popupOf(portal)) continue;
		const popup = portal.querySelector<HTMLElement>('[role="dialog"][data-open], [role="alertdialog"][data-open]');
		if (!popup || popup.closest('[hidden]')) continue;
		if (popup.getClientRects().length) open(document.createElement('button'), { shown: portal });
	}
}

export function idle(): void {
	adoptShown();
	followOpen(sync);
}

// Base UI's FloatingFocusManager gives focus back to what had it before a dialog opened without a trigger: a stand-in trigger.
function focusReturn(): HTMLElement {
	const at = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
	// Opened from a menu item: the menu closes first and gives focus back to its trigger, where the dialog returns it.
	const before = (at && popupOf(at)?.trigger) || at;
	const stand = document.createElement('button');
	stand.focus = (options?: FocusOptions) => before?.focus(options);
	return stand;
}

/**
 * A dialog the page opens itself (its open prop): focus goes back where it was when it closes, as Base UI's
 * FloatingFocusManager returns it; a trigger the page has for it shows it open meanwhile.
 */
export function show(key: string): boolean {
	if (isOpen(key)) return false;
	const p = open(focusReturn(), { key });
	if (!p) return false;
	const trigger = document.getElementById(key);
	if (trigger?.matches(TRIGGER)) {
		setTrigger(trigger, true);
		const done = undo.get(p);
		undo.set(p, () => {
			done?.();
			setTrigger(trigger, false);
		});
	}
	return true;
}

/** Closes the dialog of a layer key, as its open prop turning false does. */
export function hide(key: string): boolean {
	const portal = layersFor(key).find((n) => n.hasAttribute('data-base-ui-portal'));
	const p = portal && popupOf(portal);
	if (!p || !undo.has(p)) return false;
	close(p);
	return true;
}

export const shown = (key: string): boolean => isOpen(key);
