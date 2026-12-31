// What Base UI does as a popup opens and closes, for the port's popups: portals (`data-base-ui-portal`) that an `@if`
// puts into the page while they are open, or, where they cannot be one, that stay and are shown by `hidden`.
//  - opening: the popup is placed against its trigger before the first paint, so its opening animation starts there;
//  - open: a popup stands at the end of the body or of its dialog, as in React's portal (`carry`);
//  - closing: the popup stays on screen as `data-closed` until the closing animation of the kit's classes is over (one
//    already out of the page is put back for it, at the end of the body), and
//    the focus goes back to what had it before;
//  - open: the trigger says so (`aria-expanded`, `data-popup-open`, `data-pressed`), the page does not scroll under a
//    menu, a select or a dialog, and what is behind a dialog is hidden from assistive technology.
import { controlOf } from './focus.ts';

const PORTAL = '[data-base-ui-portal]';

/** Popups on their way out, at the end of the body. A dialog is kept through a page change: closed, a deal's is still fading as
 * the board's page is put in place. A drawer or sheet goes with its page. */
const leavers = new Set<HTMLElement>();
/** Those the original takes out of the page with what holds them: they do not fade, and give the focus to nothing (`data-plainly`), but
 * for a task's (`data-plainly="back"`). */
const plain = new WeakSet<Element>();
/** Says that the open popup `id` stands in goes with what holds it: a row's menu, as its press takes the row away. */
export const goWithHolder = (id: string): void => {
	const portal = document.getElementById(id)?.closest(PORTAL);
	if (portal) plain.add(portal);
};
/** What stands in the place of each popup carried to the end of the body. */
const placeOf = new WeakMap<Element, Comment>();
/** What a popup says by an event of its own to the elements around its component. */
const TOLD = ['contactsave', 'editorclose', 'filterset', 'pagechange', 'perpagechange', 'picturechange', 'rowsave', 'selectchange', 'tagsaved', 'taskdelete'];

/** `closest`, going on from a popup to where its component is. */
export function closestHome(el: Element, selector: string): HTMLElement | null {
	for (let at: Element | null | undefined = el; at; ) {
		const found = at.closest<HTMLElement>(selector);
		if (found) return found;
		at = placeOf.get(at.closest(PORTAL)!)?.parentElement;
	}
	return null;
}

/** Where each placed popup's positioner is, from the page's corner (`fixed`: the window's). */
const spots = new WeakMap<Element, { x: number; y: number; fixed: boolean }>();

/** Whether the last press was a finger's. */
let finger = false;

/** How long a popup may take to come (its code is fetched the first time), in ms. */
const PATIENCE = 10_000;
/** Popups asked to open and not placed yet. */
const waiting = new Set<() => boolean>();
/** Put into the page and not yet carried to its place, which waits a moment, still before the next paint: Markless looks for a
 * popup's handlers where it has put it. */
const entering = new Set<HTMLElement>();
/** The trigger each open popup was placed against. */
const triggers = new WeakMap<Element, HTMLElement>();
const placeWaiting = () => {
	for (const place of waiting) if (place()) waiting.delete(place);
};

/**
 * Base UI's `alignItemWithTrigger` (select/popup/SelectPopup.js): a select lays its chosen option, or its first, over
 * the value in its trigger, as tall as the window lets it. False where the trigger is too near an edge for that.
 */
function alignOver(target: HTMLElement, el: HTMLElement, popup: HTMLElement): boolean {
	const t = target.getBoundingClientRect();
	const vh = document.documentElement.clientHeight;
	const vw = document.documentElement.clientWidth;
	const margin = 10;
	const room = vh - 2 * margin;
	if (t.top < 20 || t.bottom > room - 20) return false;
	popup.style.transition = 'none';
	const vars = `--anchor-width: ${Math.round(t.width)}px; --available-height: ${vh}px;`;
	el.setAttribute('style', `position: fixed; top: 0px; left: 0px; width: max-content; ${vars}`);
	// Inside a dialog `fixed` counts from the dialog: `p` says where that is.
	const p = el.getBoundingClientRect();
	const value = target.querySelector('[data-slot="select-value"]')?.getBoundingClientRect();
	const text = (popup.querySelector('[role="option"][aria-selected="true"]') ?? popup.querySelector('[role="option"]'))?.firstElementChild?.getBoundingClientRect();
	const left = value && text ? p.left + value.left - text.left : t.left;
	const offset = value && text ? text.top - p.top + text.height / 2 - (value.top - t.top + value.height / 2) : 0;
	const ideal = room - t.top + offset + margin;
	const scroll = Math.max(0, ideal - room);
	const most = Math.max(0, p.height - Math.min(room, ideal));
	// Whole and hanging from its top, or cut off by the window's lower edge.
	const whole = scroll >= most - 1;
	const height = whole ? Math.min(room, p.height) - (scroll - most) : Math.min(room, ideal);
	if (Math.ceil(height) + 1 < Math.min(p.height, 100)) return false;
	const top = whole ? margin + (p.height >= room - 2 * margin ? 0 : Math.max(0, room - ideal)) : vh - margin - height;
	// The list keeps the height it could have beside its trigger, and scrolls in it.
	const below = vh - t.bottom - 9;
	const above = t.top - 9;
	const cap = `--anchor-width: ${Math.round(t.width)}px; --available-height: ${Math.round(p.height > below && above > below ? above : below)}px;`;
	el.setAttribute('style', `position: fixed; top: ${top - p.top}px; left: ${Math.max(5, Math.min(left, vw - 5 - p.width)) - p.left}px; height: ${height}px; ${cap}`);
	spots.set(el, { x: Math.max(5, Math.min(left, vw - 5 - p.width)), y: top, fixed: true });
	popup.style.height = '100%';
	popup.setAttribute('data-side', 'none');
	if (el.hasAttribute('data-side')) el.setAttribute('data-side', 'none');
	const list = popup.querySelector<HTMLElement>('[role="listbox"]') ?? popup;
	if (list !== popup) list.setAttribute('style', 'position: relative; max-height: 100%; overflow: hidden auto; scrollbar-width: none;');
	list.scrollTop = whole ? list.scrollHeight : scroll;
	const edge = !whole ? 'bottom' : p.height >= room - 2 * margin ? 'top' : undefined;
	growWithScroll(el, popup, list, edge, vh - margin, p.top);
	popup.style.setProperty('--transform-origin', `50% ${text ? Math.max(0, Math.min(100, ((text.top + text.height / 2 - p.top) / p.height) * 100)) : 50}%`);
	void popup.offsetWidth;
	popup.style.removeProperty('transition');
	return true;
}

const CHEVRON = { up: 'm18 15-6-6-6 6', down: 'm6 9 6 6 6-6' };
const ARROW = "z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4";
/**
 * A list over its trigger that is cut off by the window grows as it is scrolled, from the `edge` of the window it hangs on, and shows an
 * arrow where there is more, which scrolls it while the pointer moves over it (SelectPopup.js: handleScroll; SelectScrollArrow.js).
 */
function growWithScroll(el: HTMLElement, popup: HTMLElement, list: HTMLElement, edge: 'top' | 'bottom' | undefined, floor: number, from: number): void {
	const most = Math.min(floor - 10, parseFloat(getComputedStyle(popup).maxHeight) || Infinity);
	let full = !edge || el.offsetHeight >= most - 1;
	const last = () => Math.max(0, list.scrollHeight - list.clientHeight);
	const arrows: Partial<Record<'up' | 'down', HTMLElement>> = {};
	const show = (way: 'up' | 'down', on: boolean) => {
		if (on === Boolean(arrows[way]?.isConnected)) return;
		if (!on) return arrows[way]!.remove();
		const arrow = (arrows[way] ??= document.createElement('div'));
		if (!arrow.firstChild) {
			for (const [name, value] of Object.entries({ 'aria-hidden': 'true', 'data-direction': way, 'data-visible': '', 'data-side': 'none', 'data-slot': `select-scroll-${way}-button`, class: `${way === 'up' ? 'top-0' : 'bottom-0'} ${ARROW}`, style: 'position: absolute;' })) arrow.setAttribute(name, value);
			arrow.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-${way}" aria-hidden="true"><path d="${CHEVRON[way]}"></path></svg>`;
			let going: ReturnType<typeof setTimeout> | undefined;
			const step = () => {
				going = undefined;
				const items = [...list.querySelectorAll<HTMLElement>('[role="option"]')];
				const covered = arrow.offsetHeight;
				if (!arrow.isConnected || !items.length) return;
				if (way === 'up') {
					const next = items.filter((item) => item.offsetTop < list.scrollTop + covered - 1).at(-1);
					list.scrollTop = next ? next.offsetTop - covered : 0;
				} else {
					const next = items.find((item) => item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight - covered + 1);
					list.scrollTop = next ? next.offsetTop + next.offsetHeight - list.clientHeight + covered : last();
				}
				going = setTimeout(step, 40);
			};
			arrow.addEventListener('mousemove', (event) => {
				if (going || (!event.movementX && !event.movementY)) return;
				popup.focus({ preventScroll: true });
				going = setTimeout(step, 40);
			});
			arrow.addEventListener('mouseleave', () => {
				clearTimeout(going);
				going = undefined;
			});
		}
		if (list === popup) popup[way === 'up' ? 'prepend' : 'append'](arrow);
		else list[way === 'up' ? 'before' : 'after'](arrow);
	};
	const look = () => {
		show('up', list.scrollTop > 1);
		show('down', list.scrollTop < last() - 1);
	};
	const grow = () => {
		if (full) return look();
		const height = el.offsetHeight;
		const more = edge === 'top' ? last() - list.scrollTop : list.scrollTop;
		const next = Math.ceil(Math.min(height + more, most));
		const set = (to: number) => {
			el.style.height = `${to}px`;
			if (edge === 'bottom') el.style.top = `${floor - to - from}px`;
			const spot = spots.get(el);
			if (spot && edge === 'bottom') spots.set(el, { ...spot, y: floor - to });
		};
		if (more <= 1) {
			if (more > 0) set(Math.min(height + more, most));
			list.scrollTop = edge === 'top' ? last() : 0;
			full = most - (height + more) <= 1;
			return look();
		}
		const over = height + more - most;
		const at = most - next > 1 ? (edge === 'top' ? Infinity : 0) : edge === 'bottom' && list.scrollTop < last() ? list.scrollTop - (more - over) : undefined;
		set(next);
		if (at !== undefined) {
			const to = Math.max(0, Math.min(at, last()));
			if (Math.abs(list.scrollTop - to) > 1) list.scrollTop = to;
		}
		full = next >= most - 1;
		look();
	};
	look();
	// Not for where it was just put.
	requestAnimationFrame(() => list.addEventListener('scroll', grow));
}

/** Beside its trigger, on a side with room for it. */
function beside(target: HTMLElement, el: HTMLElement, popup: HTMLElement, wanted: 'bottom' | 'top' | 'right' | 'left', align: 'start' | 'center' | 'end', offset: number, again = false): void {
	// Measured with no transition: the kit's `transition` would run the origin from where it was before. (Its trigger scrolled away from
	// under it, it does, as in the original.)
	if (!again) popup.style.transition = 'none';
	const a = target.getBoundingClientRect();
	// Off the page's flow before it is measured: in it, the popup is as wide as what holds it, and would be moved to
	// the left edge to fit.
	el.setAttribute('style', `position: absolute; top: 0px; left: 0px; width: max-content; --anchor-width: ${Math.round(a.width)}px;`);
	// The size without the opening animation's scale, which has begun.
	const p = { width: popup.offsetWidth, height: popup.offsetHeight };
	const vw = document.documentElement.clientWidth;
	const vh = document.documentElement.clientHeight;
	// Without the room it needs on its side, it goes to the other if there is more there (Floating UI's flip).
	const above = a.top - offset - 5;
	const below = vh - a.bottom - offset - 5;
	const side = wanted === 'bottom' && p.height > below && above > below ? 'top' : wanted === 'top' && p.height > above && below > above ? 'bottom' : wanted;
	popup.setAttribute('data-align', align);
	if (side !== (popup.dataset.side ?? wanted)) for (const part of [popup, ...el.querySelectorAll('[data-side]'), el]) if (part === popup || part.hasAttribute('data-side')) part.setAttribute('data-side', side);
	// A menu or list longer than the room there is scrolls in it.
	const height = Math.min(p.height, side === 'top' ? above : side === 'bottom' ? below : p.height);
	let x = align === 'start' ? a.left : align === 'end' ? a.right - p.width : a.left + a.width / 2 - p.width / 2;
	let y = side === 'bottom' ? a.bottom + offset : side === 'top' ? a.top - offset - height : a.top;
	if (side === 'right') x = a.right + offset;
	if (side === 'left') x = a.left - offset - p.width;
	x = Math.max(5, Math.min(x, vw - p.width - 5));
	const availableHeight = side === 'bottom' ? below : side === 'top' ? above : vh - 10;
	const originX = align === 'end' ? '100%' : align === 'start' ? '0px' : '50%';
	const originY = side === 'bottom' ? `-${offset}px` : side === 'top' ? `calc(100% + ${offset}px)` : '0px';
	// From the positioner's containing block: the page, unless its portal is lifted over a drawer.
	const parent = el.offsetParent;
	const from = parent && parent !== document.body ? parent.getBoundingClientRect() : { left: -scrollX, top: -scrollY };
	el.setAttribute('style', `position: absolute; top: 0px; left: 0px; --available-width: ${vw - 10}px; --available-height: ${Math.round(availableHeight)}px; --anchor-width: ${Math.round(a.width)}px; --anchor-height: ${Math.round(a.height)}px; --transform-origin: ${originX} ${originY}; transform: translate(${Math.round(x) - from.left}px, ${Math.round(y) - from.top}px);`);
	spots.set(el, { x: Math.round(x) + scrollX, y: Math.round(y) + scrollY, fixed: false });
	void popup.offsetWidth;
	popup.style.removeProperty('transition');
}

/**
 * Base UI's positioner (Floating UI): places the positioner with id `positioner` against the element with id `anchor`,
 * on `asked` side (`over`: over its trigger, or below where that has no room) with `align`, `offset` px away, writing the inline style Base UI writes (absolute, translate, the
 * --available-* and --anchor-* variables, --transform-origin), and focuses the popup in it. Called from the handler
 * that opens it; done once the page shows the popup.
 */
export function placePopup(anchor: string, positioner: string, asked: 'bottom' | 'top' | 'right' | 'left' | 'over' = 'bottom', align: 'start' | 'center' | 'end' = 'start', offset = 4): void {
	const place = (): boolean => {
		const target = document.getElementById(anchor);
		const el = document.getElementById(positioner);
		if (!target || !el || entering.has(el.closest<HTMLElement>(PORTAL)!)) return false;
		const popup = (el.querySelector('[role=menu],[role=dialog],[role=listbox],[data-slot$=content]') ?? el) as HTMLElement;
		if (!popup.getClientRects().length) return false;
		// What catches a press outside leaves the trigger free (Base UI's InternalBackdrop), whose press closes it again.
		const backdrop = el.previousElementSibling;
		const free = () => {
			if (!(backdrop instanceof HTMLElement) || backdrop.style.position !== 'fixed') return;
			const { left, right, top, bottom } = target.getBoundingClientRect();
			// It starts without the pointer: until here it lay over its trigger too, which lost its hover for a picture. Behind a popover the page
			// stays in reach: the press that closes it does what it was for, too (`outside` below).
			backdrop.style.pointerEvents = popup.matches('[data-slot="popover-content"]') ? 'none' : '';
			backdrop.style.clipPath = `polygon(0% 0%,100% 0%,100% 100%,0% 100%,0% 0%,${left}px ${top}px,${left}px ${bottom}px,${right}px ${bottom}px,${right}px ${top}px,${left}px ${top}px)`;
		};
		free();
		// Out of the page's flow before anything is measured: in it, it moves its own trigger.
		el.style.position = 'absolute';
		if (asked !== 'over' || !alignOver(target, el, popup)) {
			const put = (again?: boolean) => beside(target, el, popup, asked === 'over' ? 'bottom' : asked, asked === 'over' ? 'center' : align, offset, again);
			put();
			// Results that come later make it taller, what is chosen its trigger wider, also as it fades: it is placed again (Floating UI's autoUpdate).
			const sizes = () => `${popup.offsetWidth} ${popup.offsetHeight} ${target.offsetWidth} ${target.offsetHeight}`;
			let size = sizes();
			const grown = new ResizeObserver(() => {
				if (!popup.isConnected) return grown.disconnect();
				const now = sizes();
				if (now === size || !popup.getClientRects().length) return;
				put();
				size = sizes();
			});
			grown.observe(popup);
			grown.observe(target);
			// What holds its trigger is scrolled (a dialog): it goes with it, and to the other side where there is room then.
			const scrolled = ({ target: moved }: Event) => {
				if (!popup.isConnected) return document.removeEventListener('scroll', scrolled, true);
				if (moved === document || !(moved as Element).contains(target) || !popup.getClientRects().length) return;
				put(true);
				free();
			};
			document.addEventListener('scroll', scrolled, { capture: true, passive: true });
		}
		const portal = el.closest(PORTAL);
		if (portal) {
			triggers.set(portal, target);
			nameFor(portal, target, popup, positioner);
		}
		// Written here too: a trigger in a list's row cannot follow the state of its component (Markless keeps a row's
		// expressions as first drawn).
		target.setAttribute('aria-expanded', 'true');
		for (const el of openMarks(target)) el.setAttribute('data-popup-open', '');
		target.setAttribute('data-pressed', '');
		if (target.matches('[data-slot="select-trigger"]')) target.setAttribute('data-popup-side', asked === 'top' ? 'top' : 'bottom');
		// A select opens on its chosen option or its first, a menu on the item that holds a control of its own ("Create new tag"), any other popup on itself.
		const chosen = popup.matches('[data-slot="select-content"]') ? (popup.querySelector<HTMLElement>('[role="option"][aria-selected="true"]') ?? popup.querySelector<HTMLElement>('[role="option"]')) : null;
		const own = popup.querySelector('[role="menuitem"] button')?.closest<HTMLElement>('[role="menuitem"]');
		if (!popup.contains(document.activeElement)) (chosen ?? own ?? popup).focus({ preventScroll: true });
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

const OWNS = 'clip-path: inset(50%); position: fixed; top: 0px; left: 0px;';
/** A popup stands at the end of the body, and is read right after its trigger (Base UI's FloatingPortal); the trigger names what it opened. */
function nameFor(portal: Element, trigger: HTMLElement, popup: HTMLElement, name: string): void {
	portal.id ||= `${name}-portal`;
	const named = popup.matches('[data-slot="select-content"]') ? (popup.querySelector('[role="listbox"]') ?? popup) : popup;
	named.id ||= `${name}-popup`;
	trigger.setAttribute('aria-controls', named.id);
	if (owners.has(portal)) return;
	const own: Element[] = [];
	// What turns the focus back at the edges of a popup (Floating UI's FocusGuard): on both sides of it, of where it was declared, and of its trigger unless that is a list's.
	const guard = (type?: 'inside' | 'outside') => {
		const el = document.createElement('span');
		if (type) el.dataset.type = type;
		for (const [key, value] of Object.entries({ 'aria-hidden': 'true', tabindex: '0', 'data-base-ui-focus-guard': '', style: GUARD })) el.setAttribute(key, value);
		own.push(el);
		return el;
	};
	let last: Element = trigger;
	if (!popup.matches('[data-slot="select-content"]')) {
		trigger.before(guard());
		trigger.after((last = guard()));
	}
	// The header's menus have their owner and the guards inside written out.
	let owner = document.querySelector(`[aria-owns="${portal.id}"]`);
	if (!owner) {
		owner = document.createElement('span');
		owner.setAttribute('aria-owns', portal.id);
		owner.setAttribute('style', OWNS);
		own.push(owner);
		(popup.matches('[data-slot="popover-content"]') ? trigger.parentElement! : last).after(owner);
	}
	owner.before(guard('outside'));
	owner.after(guard('outside'));
	if (!popup.previousElementSibling?.matches('[data-base-ui-focus-guard]')) {
		popup.before(guard('inside'));
		popup.after(guard('inside'));
	}
	owners.set(portal, own);
}
/** What stands around a dialog: one more layer under the dimmed page, and what turns the focus back at its edges. */
function frame(portal: HTMLElement): void {
	const dialog = portal.querySelector<HTMLElement>(':scope > [data-slot="dialog-content"]');
	if (!dialog || portal.querySelector(':scope > [data-base-ui-focus-guard]')) return;
	const part = (name: string, attributes: Record<string, string>) => {
		const el = document.createElement(name);
		for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
		return el;
	};
	const guard = () => part('span', { 'data-type': 'inside', 'aria-hidden': 'true', tabindex: '0', 'data-base-ui-focus-guard': '', style: GUARD });
	portal.querySelector<HTMLElement>(':scope > [data-slot="dialog-overlay"]')?.style.setProperty('user-select', 'none');
	portal.prepend(part('div', { role: 'presentation', 'aria-hidden': 'true', style: 'position: fixed; inset: 0px; user-select: none;' }));
	dialog.before(guard());
	dialog.after(guard());
}
const GUARD = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
const owners = new WeakMap<Element, Element[]>();

/** What says a popup is open: its trigger and, on a select, the icon in it. */
const openMarks = (trigger: HTMLElement): Element[] => [trigger, ...(trigger.matches('[data-slot="select-trigger"]') ? trigger.querySelectorAll(':scope > span[aria-hidden="true"]') : [])];

const MODAL = '[data-slot="dialog-content"], [data-slot="drawer-popup"], [data-slot="sheet-content"]';
/** What fades lets the pointer through to the page. A dialog does not: the second of two quick presses on its X, or beside it,
 * is still its own, as in the original, and opens nothing behind it. */
const letThrough = (portal: HTMLElement) => {
	if (!portal.querySelector(MODAL)) portal.style.setProperty('pointer-events', 'none');
};
/** Popups that come and go by a transition from and to the edge (ui/drawer.tsx, ui/sheet.tsx). */
const SLIDES = '[data-slot="drawer-popup"], [data-slot="sheet-content"]';
const LOCKS = `${MODAL}, [data-slot="dropdown-menu-content"], [data-slot="select-content"], [data-modal="true"] [data-slot="popover-content"]`;
/** What closes before the dialog it was opened from. */
const LIGHT = '[data-slot="dropdown-menu-content"], [data-slot="select-content"], [data-slot="popover-content"]';
/** What a page put in place would close. */
const HOLDS = `${MODAL}, ${LIGHT}`;
const isOpen = (el: Element) => el.getClientRects().length > 0 && !el.closest('[data-closed]');
let hidden: Element[] = [];
/** A deal's dialog is a page's own and is drawn again with it. */
const waits = (el: Element) => !closestHome(el, '#deal-dialogs');

/** Opened since the visitor asked for another page, each with what finds the control that did it. */
let since: Map<HTMLElement, () => HTMLElement | undefined> | undefined;
/**
 * A page for another address (a filter, a page number) closes what was opened while it was on its way, where the original's list
 * changes under it: the function given back, called once that page is in place, opens it again.
 */
export function holdPopups(): () => void {
	const mine = new Map<HTMLElement, () => HTMLElement | undefined>();
	since = mine;
	return () => {
		if (since === mine) since = undefined;
		const [portal, control] = [...mine].at(-1) ?? [];
		if (!portal || !control) return;
		// What was typed to search in it; a form's fields are of its own making, and a dialog with a form is not opened by one.
		const search = '[cmdk-input], input[role="combobox"], input[type="search"]';
		const typed = portal.querySelector<HTMLInputElement>(search)?.value;
		requestAnimationFrame(() => {
			if ([...document.querySelectorAll(HOLDS)].some(isOpen)) return;
			control()?.click();
			let frames = 60;
			const fill = () => {
				const field = [...document.querySelectorAll<HTMLInputElement>(search)].find((el) => el.closest(PORTAL) && el.getClientRects().length > 0);
				if (!field) return void (frames-- && requestAnimationFrame(fill));
				// (lib/focus.ts may have put it back, but it is still to be searched for.)
				if (field.value && field.value !== typed) return;
				field.value = typed!;
				field.dispatchEvent(new Event('input', { bubbles: true }));
			};
			if (typed) fill();
		});
	};
}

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

/** Opened by a finger: a select then opens below its trigger, not over it. */
export const touched = (event: MouseEvent): boolean => (event as PointerEvent).pointerType === 'touch';

/** Puts the popups that have just come where they stand. Before anything asks how one looks: styled where it was put in and then
 * moved, it would start its opening animation a second time. */
let placeNew: (() => void) | undefined;

/** Focuses `selector` once a popup just asked to open shows it (its component is put into the page a little later). */
export function focusSoon(selector: string): void {
	const until = performance.now() + PATIENCE;
	const look = () => {
		placeNew?.();
		const el = document.querySelector<HTMLElement>(selector);
		// By a finger a popover's search field waits to be touched: the popover has the focus.
		if (el?.getClientRects().length) ((finger && el.closest<HTMLElement>('[data-slot="popover-content"]')) || el).focus({ preventScroll: true });
		else if (performance.now() < until) requestAnimationFrame(look);
	};
	requestAnimationFrame(look);
}

/** What the tab key goes to in an element, in order. */
const tabbable = (within: HTMLElement): HTMLElement[] =>
	[...within.querySelectorAll<HTMLElement>('a[href], button, input:not([type="hidden"]), textarea, select, [tabindex]')].filter((el) => el.tabIndex >= 0 && !el.matches(':disabled, [data-type="inside"], [data-base-ui-focus-guard]') && el.getClientRects().length > 0 && el.checkVisibility({ visibilityProperty: true }));

/** A dialog takes the focus as it opens, its first control, unless its own code has put it somewhere in it by then. */
function focusInside(portal: HTMLElement, first?: HTMLElement | null): void {
	let frames = 4;
	const look = () => {
		if (!portal.isConnected || portal.contains(document.activeElement)) return;
		// A field that asks for it has it before the popup is first painted (React's autoFocus).
		const asks = portal.querySelector<HTMLElement>('[data-autofocus]');
		if (asks?.getClientRects().length) return asks.focus({ preventScroll: true });
		if (frames--) return void requestAnimationFrame(look);
		const dialog = [...portal.querySelectorAll<HTMLElement>(MODAL)].find(isOpen);
		// The field that asks for it, the dialog itself where that asks for it (`data-focus-self`), or its first control.
		first ??= dialog?.querySelector<HTMLElement>('[data-autofocus]') ?? (dialog?.hasAttribute('data-focus-self') ? dialog : undefined);
		// Opened by a finger (Base UI), so that no keyboard comes up: a drawer leaves the focus where it was, a sheet takes it itself.
		if (finger && !first && dialog?.matches('[data-slot="drawer-popup"]')) return;
		if (finger && !first && dialog?.matches('[data-slot="sheet-content"]')) first = dialog;
		first ??= dialog && [...dialog.querySelectorAll<HTMLElement>('a[href], button, input:not([type="hidden"]), textarea, select, [tabindex="0"]')].find((el) => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0);
		(first ?? dialog)?.focus({ preventScroll: true });
	};
	if (portal.querySelector('[data-autofocus]')) look();
	else requestAnimationFrame(look);
}

/** What had the focus as each popup opened. Kept through page changes: a dialog's own page can come while it is open. */
const openers = new WeakMap<HTMLElement, Element | null>();
let documentLoaded = true;
/** The address the document was loaded at, until another page comes: a window that becomes a phone's, or no longer is one, draws its dialog anew. */
let loadedAt: string | undefined;
export const popups = (_el: HTMLElement) => {
	/** The first page of the document; the next ones come by the app's own navigation. */
	const firstPage = documentLoaded;
	documentLoaded = false;
	if (firstPage) loadedAt = location.pathname;
	else if (location.pathname !== loadedAt) loadedAt = undefined;
	/** Portals on their way out, with what puts them back as they were. */
	const closing = new Map<HTMLElement, () => void>();
	/** The trigger no longer says it is open. What it answers gives the focus back to it, if that is still in the popup. */
	const leave = (portal: HTMLElement): (() => void) => {
		const trigger = triggers.get(portal);
		since?.delete(portal);
		triggers.delete(portal);
		trigger?.setAttribute('aria-expanded', 'false');
		if (trigger) for (const el of openMarks(trigger)) el.removeAttribute('data-popup-open');
		trigger?.removeAttribute('data-pressed');
		trigger?.removeAttribute('data-popup-side');
		trigger?.removeAttribute('aria-controls');
		for (const el of owners.get(portal) ?? []) el.remove();
		owners.delete(portal);
		const opener = openers.get(portal);
		return () => {
			const focused = document.activeElement;
			if ((!plain.has(portal) || portal.dataset.plainly === 'back') && opener instanceof HTMLElement && opener.isConnected && (!focused || focused === document.body || portal.contains(focused))) opener.focus({ preventScroll: true });
		};
	};
	/** What has the focus, or had it before the popup that is on its way out with it. */
	const holder = () => {
		const leaving = document.activeElement?.closest<HTMLElement>(PORTAL);
		return leaving && leavers.has(leaving) ? (openers.get(leaving) ?? null) : document.activeElement;
	};
	/** A popup an `@if` took out of the page is put back at the end of the body, where the original has its popups, until its
	 * closing animation is over. Until then it keeps the focus (Base UI's focus manager), but for a select. */
	const playExit = (portal: HTMLElement, back: () => void) => {
		const parts = [...portal.querySelectorAll<HTMLElement>('[data-open]')];
		const goes = parts.length > 0 && !plain.has(portal);
		if (!goes || portal.querySelector('[data-slot="select-content"]')) back();
		if (!goes) return remove(portal);
		letThrough(portal);
		// Opened again while it fades, the new one is looked for by the same ids: they are not this one's any more.
		for (const el of portal.querySelectorAll('[id]')) el.removeAttribute('id');
		// It was placed from the element that held it; now it is from the body.
		for (const el of portal.isConnected ? [] : portal.querySelectorAll<HTMLElement>('[role="presentation"]')) {
			const spot = spots.get(el);
			if (spot?.fixed) Object.assign(el.style, { left: `${spot.x}px`, top: `${spot.y}px` });
			else if (spot) el.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
		}
		// A drawer leaves by a transition, which needs a place to start from; the others by an animation of their own.
		const slides = portal.querySelector(SLIDES) !== null;
		const ending = () => {
			for (const part of parts) {
				// How long a drawer takes to go counts from the swipe that let it go (Base UI); closed by a press, all of it.
				if (part.matches('[data-slot^="drawer-"]')) part.style.setProperty('--drawer-swipe-strength', '1');
				part.removeAttribute('data-open');
				part.setAttribute('data-closed', '');
				part.setAttribute('data-ending-style', '');
			}
		};
		if (!slides) ending();
		leavers.add(portal);
		// The list of a field in it closed as the field let go of the focus; put back into the page, it would come in once more.
		if (!portal.isConnected) for (const list of portal.querySelectorAll('[cmdk-list-sizer] > .animate-in')) list.remove();
		if (!portal.isConnected) document.body.append(portal);
		if (slides) {
			void portal.offsetWidth;
			ending();
		}
		const running = parts.flatMap((part) => part.getAnimations());
		void Promise.allSettled(running.map((a) => a.finished)).then(() => {
			back();
			remove(portal);
			leavers.delete(portal);
		});
	};
	/** An open popup stands at the end of the body, or of the dialog it was opened from, as the original's (React's portal),
	 * with this in its place. The marks Markless finds an `@if`'s content by, from an event up, go with it, so its handlers and
	 * its own `@if`s work there (LOG M34); what it says to the elements around its component is said from its place (`TOLD`). */
	const places = new Map<Node, HTMLElement>();
	const carry = (portal: HTMLElement) => {
		const to = portal.parentElement?.closest(PORTAL) ?? document.body;
		// Beside the page already: the layout's own, and the board's dialogs (which load in place: an `@try` moved away never settles).
		if (portal.parentElement === to || portal.parentElement?.id === 'root' || (to === document.body && !portal.closest('#root'))) return;
		const place = document.createComment('popup');
		places.set(place, portal);
		placeOf.set(portal, place);
		for (const name of TOLD) portal.addEventListener(name, tell);
		const focused = portal.contains(document.activeElement) ? (document.activeElement as HTMLElement) : undefined;
		const mark = (n: Node | null) => (n?.nodeType === Node.COMMENT_NODE ? [n.cloneNode()] : []);
		const [before, after] = [mark(portal.previousSibling), mark(portal.nextSibling)];
		marks.set(portal, [...before, ...after]);
		portal.replaceWith(place);
		to.append(...before, portal, ...after);
		focused?.focus({ preventScroll: true });
	};
	const marks = new WeakMap<Element, Node[]>();
	const remove = (portal: HTMLElement) => {
		for (const mark of marks.get(portal) ?? []) mark.parentNode?.removeChild(mark);
		portal.remove();
	};
	const tell = (event: Event) => {
		if (event.bubbles) placeOf.get(event.currentTarget as Element)?.dispatchEvent(new CustomEvent(event.type, { bubbles: true, detail: (event as CustomEvent).detail }));
	};
	/** Popups whose place has gone: closed by itself, or with what it was in, and then at once. Says whether there were any. */
	const closeCarried = (removed: Set<Node>): boolean => {
		let any = false;
		for (const [place, portal] of places) {
			if (place.isConnected) continue;
			places.delete(place);
			any = true;
			const control = since?.get(portal);
			const back = leave(portal);
			// Gone with the part of the page it was in, not closed: still to be opened again.
			if (control && !removed.has(place)) since?.set(portal, control);
			if (removed.has(place)) playExit(portal, back);
			else {
				back();
				remove(portal);
			}
		}
		return any;
	};
	/** A drawer or sheet slides in from its edge: put there before anything asks how it looks, or it would go there by its
	 * transition. The phone's filter sheet, drawn again with the list behind it, was open already. */
	const start = (portal: HTMLElement) => {
		if (!portal.querySelector(SLIDES) || portal.hasAttribute('data-reopened')) return;
		for (const part of portal.querySelectorAll('[data-open]')) part.setAttribute('data-starting-style', '');
	};
	/** A popup an `@if` put into the page. */
	const enter = (portal: HTMLElement) => {
		frame(portal);
		if (placeOf.has(portal)) return;
		if (portal.hasAttribute('data-plainly')) plain.add(portal);
		if (portal.querySelector(HOLDS) && waits(portal)) {
			const by = triggers.get(portal) ?? openers.get(portal);
			if (since && by instanceof HTMLElement && by !== document.body) since.set(portal, controlOf(by));
		}
		carry(portal);
		if (portal.querySelector(MODAL) && !portal.hasAttribute('data-reopened')) focusInside(portal);
		// From the edge it was put at (`start`), before the first paint.
		void portal.offsetWidth;
		for (const part of portal.querySelectorAll('[data-starting-style]')) part.removeAttribute('data-starting-style');
	};
	const close = (portal: HTMLElement) => {
		const back = leave(portal);
		const parts = [...portal.querySelectorAll<HTMLElement>('[data-open]')];
		if (!parts.length || closing.has(portal)) return back();
		portal.style.setProperty('display', 'block', 'important');
		letThrough(portal);
		for (const part of parts) {
			part.removeAttribute('data-open');
			part.setAttribute('data-closed', '');
			part.setAttribute('data-ending-style', '');
		}
		const done = () => {
			if (closing.get(portal) !== done) return;
			closing.delete(portal);
			if (portal.hidden) back();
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
	// The dialog the focus is in has it itself when the control that had it goes (Floating UI's focus manager).
	// (Drawn again with the focus in it, nothing says so.)
	let holding = document.activeElement as HTMLElement | null;
	let inside = holding?.closest<HTMLElement>(MODAL) ?? null;
	const follow = (event: FocusEvent) => {
		// (A link asked for ahead is told of a focus it does not have.)
		if (event.target !== document.activeElement) return;
		// The kit's guards stand before and after a dialog and hand the focus on: from before it to its end, from after it to its start.
		const guard = event.target as HTMLElement;
		const guarded = guard.matches('span[data-type="inside"]') && guard.closest(PORTAL)?.querySelector<HTMLElement>(MODAL);
		if (guarded && isOpen(guarded)) return tabbable(guarded).at(guard.compareDocumentPosition(guarded) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 0)?.focus();
		holding = event.target as HTMLElement;
		inside = holding.closest<HTMLElement>(MODAL);
	};
	document.addEventListener('focusin', follow);
	const comeIn = () => {
		const now = [...entering];
		entering.clear();
		for (const portal of now) if (portal.isConnected) enter(portal);
		if (waiting.size) placeWaiting();
		settlePage();
	};
	placeNew = () => {
		if (entering.size) comeIn();
	};
	/** Markless empties what an `@if` showed as it closes. One that was moved is still seen while it fades: it is given back what it showed. */
	const keepShown = (changes: MutationRecord[]) => {
		const went = [...places].filter(([place]) => !place.isConnected).map(([, portal]) => portal);
		if (went.length) for (const { type, target, attributeName, oldValue, addedNodes, removedNodes } of changes) {
			if (!went.some((portal) => portal.contains(target))) continue;
			if (type === 'attributes') {
				if (!went.includes(target as HTMLElement) && oldValue !== null) (target as Element).setAttribute(attributeName!, oldValue);
			} else if (!addedNodes.length && !target.hasChildNodes() && [...removedNodes].every((n) => n.nodeType === Node.TEXT_NODE)) target.appendChild(removedNodes[0]!);
		}
	};
	const observer = new MutationObserver((changes) => {
		keepShown(changes);
		// All of them at once: an `@try`'s marks go one by one, the popup's place among them. The page is in reach again while one fades.
		let popupsChanged = places.size > 0 && closeCarried(new Set(changes.flatMap((c) => [...c.removedNodes])));
		for (const { type, target, attributeName, oldValue, addedNodes, removedNodes } of changes) {
			if (type === 'childList') {
				for (const node of addedNodes) if (node instanceof HTMLElement && node.matches(PORTAL) && !leavers.has(node) && !placeOf.has(node)) {
					entering.add(node);
					openers.set(node, holder());
					start(node);
				}
				// Only a popup taken out by itself: one that goes with its page goes at once.
				for (const node of removedNodes)
					if (node instanceof HTMLElement && node.matches(PORTAL) && !leavers.has(node) && !placeOf.has(node) && !node.isConnected && !node.hidden) {
						playExit(node, leave(node));
					}
				popupsChanged ||= [...addedNodes, ...removedNodes].some((n) => n instanceof Element && (n.matches(PORTAL) || n.querySelector(PORTAL) !== null));
				continue;
			}
			const portal = target as HTMLElement;
			if (attributeName !== 'hidden' || !portal.matches(PORTAL)) continue;
			popupsChanged = true;
			if (portal.hidden) {
				if (oldValue === null) close(portal);
			} else {
				closing.get(portal)?.();
				if (oldValue !== null) openers.set(portal, holder());
			}
		}
		if (entering.size) requestAnimationFrame(comeIn);
		else if (waiting.size) placeWaiting();
		// (After what has just come is in its place, if any has.)
		if (popupsChanged && !entering.size) settlePage();
		// Hidden, it keeps the focus until the page is next drawn.
		setTimeout(() => {
			// (Not one that only let go of it, or was switched off: the browser goes on from there.)
			const gone = holding && (!holding.isConnected || !holding.checkVisibility({ visibilityProperty: true }));
			if (gone && inside && document.activeElement === document.body && inside.isConnected && isOpen(inside)) inside.focus({ preventScroll: true });
		}, 40);
	});
	// Escape closes what is open with the focus elsewhere, too: back on its trigger, or not yet in it.
	const escape = (event: KeyboardEvent) => {
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		const dialog = [LIGHT, MODAL].flatMap((kind) => [...document.querySelectorAll<HTMLElement>(kind)].filter(isOpen).slice(-1))[0];
		const within = (event.target as Element).closest?.(PORTAL);
		if (dialog && !dialog.contains(event.target as Node) && (!within || within === dialog.closest(PORTAL))) dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: false }));
	};
	document.addEventListener('keydown', escape);
	// Tab leaves a menu, a list or a picker for what follows its trigger, and closes it; back, it goes to the trigger, and only a
	// picker stays open (Base UI's focus manager).
	const tab = (event: KeyboardEvent) => {
		if (event.key !== 'Tab' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
		const from = event.target as HTMLElement;
		// From the trigger of an open picker: on into it, or back to what comes before, which closes it.
		const left = [...document.querySelectorAll<HTMLElement>(PORTAL)].find((portal) => triggers.get(portal) === from && portal.querySelector('[data-slot="popover-content"]'));
		const beside = left?.querySelector<HTMLElement>(LIGHT);
		if (left && beside && isOpen(beside)) {
			event.preventDefault();
			if (!event.shiftKey) return (tabbable(beside)[0] ?? beside).focus();
			const around = from.closest<HTMLElement>(MODAL);
			const all = tabbable(around ?? document.body).filter((el) => (around ? el.closest(MODAL) === around : !el.closest(PORTAL)));
			all.at(all.indexOf(from) - 1)?.focus();
			beside.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: false }));
			return;
		}
		const popup = from.closest<HTMLElement>(LIGHT);
		const dialog = popup ? undefined : [...document.querySelectorAll<HTMLElement>(MODAL)].filter(isOpen).at(-1);
		if (dialog) {
			// What had the focus in it let go of it: the browser goes on from there.
			if (from === document.body && holding?.isConnected && dialog.contains(holding)) return;
			// It goes round in a dialog, the page behind is out of reach.
			const own = tabbable(dialog);
			const inside = dialog.contains(from);
			// Opened by a finger, a drawer leaves the focus on the page, and the key goes on from there.
			if (!own.length || (!inside && from !== document.body) || (inside && from !== dialog && from !== own.at(event.shiftKey ? 0 : -1)) || (from === dialog && !event.shiftKey)) return;
			event.preventDefault();
			own.at(event.shiftKey ? -1 : 0)!.focus();
			return;
		}
		const portal = popup?.closest<HTMLElement>(PORTAL);
		const trigger = portal && triggers.get(portal);
		if (!popup || !portal || !trigger?.isConnected || !isOpen(popup)) return;
		const picker = popup.matches('[data-slot="popover-content"]');
		if (picker) {
			const own = tabbable(popup);
			const at = own.indexOf(event.target as HTMLElement);
			if (own.length && (event.shiftKey ? at > 0 : at >= 0 && at < own.length - 1)) return;
		}
		event.preventDefault();
		// A menu's item can hold a control of its own ("Create new tag"): the key goes there first.
		const held = !picker && !event.shiftKey && tabbable(popup).find((el) => !el.matches('[role^="menuitem"], [role="option"]') && from.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
		if (held) return held.focus();
		if (event.shiftKey) trigger.focus();
		else {
			const around = trigger.closest<HTMLElement>(MODAL);
			const all = tabbable(around ?? document.body).filter((el) => (around ? el.closest(MODAL) === around : !el.closest(PORTAL)));
			(all[all.indexOf(trigger) + 1] ?? (around ? all[0] : trigger))?.focus();
		}
		if (!event.shiftKey || !picker) popup.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: false }));
	};
	document.addEventListener('keydown', tab);
	// With the focus on the trigger of what is open inside a dialog, Escape is for that alone.
	const between = (event: KeyboardEvent) => {
		if (event.key !== 'Escape' || !(event.target as Element).closest?.(MODAL)) return;
		const light = [...document.querySelectorAll<HTMLElement>(LIGHT)].find((popup) => isOpen(popup) && triggers.get(popup.closest<HTMLElement>(PORTAL)!) === event.target);
		if (!light) return;
		event.stopPropagation();
		light.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: false }));
	};
	addEventListener('keydown', between, true);
	const outside = (event: PointerEvent) => {
		finger = event.pointerType === 'touch';
		for (const popover of document.querySelectorAll('[data-slot="popover-content"]')) {
			const portal = popover.closest<HTMLElement>(PORTAL);
			if (!portal || !isOpen(popover) || portal.contains(event.target as Node) || triggers.get(portal)?.contains(event.target as Node)) continue;
			portal.querySelector<HTMLElement>(':scope > [role="presentation"]')?.click();
		}
	};
	document.addEventListener('pointerdown', outside, true);
	// Beside a drawer that is still on its way up is what holds it, not the dimmed page: pressed there, it goes back down.
	const besideDrawer = ({ target }: MouseEvent) => {
		if (target instanceof Element && target.matches('[data-slot="drawer-viewport"]') && isOpen(target)) target.querySelector('[data-slot="drawer-popup"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: false }));
	};
	document.addEventListener('click', besideDrawer);
	// What catches a press beside a select or menu of a dialog lies over all of the page: pressed beside the dialog, that closes too.
	const besideBoth = ({ target, clientX, clientY }: MouseEvent) => {
		if (!(target instanceof HTMLElement) || target.style.position !== 'fixed' || !target.parentElement?.matches(PORTAL) || !target.parentElement.querySelector(LIGHT)) return;
		const dialog = target.parentElement.parentElement?.closest(PORTAL)?.querySelector<HTMLElement>('[data-slot="dialog-content"]');
		const box = dialog && isOpen(dialog) && dialog.getBoundingClientRect();
		if (box && (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom)) dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: false }));
	};
	document.addEventListener('click', besideBoth, true);
	// A page that comes with its dialog open (a deal's address): the page behind is hidden, the focus goes in.
	const open = [...document.querySelectorAll<HTMLElement>(PORTAL)].filter((portal) => portal.querySelector(MODAL) && portal.getClientRects().length + (portal.querySelector(MODAL)?.getClientRects().length ?? 0)).at(-1);
	if (open) {
		// Come by a press on a link (New Deal), which gets the focus back.
		if (!firstPage && !openers.has(open)) openers.set(open, document.activeElement);
		frame(open);
		carry(open);
		settlePage();
		// The original's deal dialogs, loaded by their address, come before their company's link, and focus the button after it.
		focusInside(open, loadedAt ? open.querySelector<HTMLElement>('[data-load-focus]') : undefined);
	}
	observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['hidden', 'disabled', 'data-disabled'] });
	return () => {
		observer.disconnect();
		document.removeEventListener('keydown', escape);
		document.removeEventListener('keydown', tab);
		removeEventListener('keydown', between, true);
		document.removeEventListener('focusin', follow);
		document.removeEventListener('pointerdown', outside, true);
		document.removeEventListener('click', besideDrawer);
		document.removeEventListener('click', besideBoth, true);
		document.body.style.overflow = '';
		for (const el of hidden) el.removeAttribute('aria-hidden');
		hidden = [];
		for (const done of [...closing.values()]) done();
		for (const portal of leavers) if (portal.querySelector(SLIDES)) remove(portal);
		for (const portal of places.values()) remove(portal);
	};
};
