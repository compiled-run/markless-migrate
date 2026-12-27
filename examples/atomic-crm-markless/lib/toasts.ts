// What sonner does with the messages of components/toaster.tsui (Toaster and Toast in its dist/index.mjs): each goes after 4 s
// without the pointer on them, a press or a hidden page, and fades; pointed at, they fan out; one can be swiped down; Alt+T goes to them.
import { live, settle, TOAST_EVENT, undo } from './notify.ts';

const LIFETIME = 4000;
/** How long one that goes stays in the page, fading. */
const UNMOUNT = 200;
const GAP = 14;
const SWIPE = 45;
const TOAST = '[data-sonner-toast]';

/** What is left of each message's time; kept through page changes, as the message is. */
const left = new Map<number, number>();
/** A picture of the messages of the page left, until the next page has drawn them. */
let still: HTMLElement | undefined;

/** On the toaster. One just shown takes the messages still open. */
export const toasts = (el: HTMLElement) => {
	const list = () => el.querySelector<HTMLElement>('[data-sonner-toaster]');
	const all = () => [...el.querySelectorAll<HTMLElement>(TOAST)];
	const idOf = (toast: HTMLElement) => Number(toast.dataset.toast);
	const heights = new WeakMap<HTMLElement, number>();
	const running = new Map<number, { from: number; timer: ReturnType<typeof setTimeout> }>();
	const leaving = new Set<number>();
	let expanded = false;
	let pressed = false;
	const since = performance.now();

	const place = () => {
		const ol = list();
		if (!ol) return;
		ol.dataset.sonnerTheme = document.documentElement.classList.contains('dark') ? 'dark' : 'light';
		let before = 0;
		let front: number | undefined;
		for (const toast of all()) {
			const height = heights.get(toast) ?? 0;
			toast.dataset.expanded = String(expanded);
			toast.style.setProperty('--initial-height', `${height}px`);
			if (toast.dataset.removed === 'true') {
				toast.style.setProperty('--offset', toast.dataset.offset ?? '0px');
				continue;
			}
			front ??= height;
			toast.dataset.offset = `${before}px`;
			toast.style.setProperty('--offset', `${before}px`);
			before += height + GAP;
		}
		if (front !== undefined) ol.style.setProperty('--front-toast-height', `${front}px`);
	};
	const pause = (id: number) => {
		const run = running.get(id);
		if (!run) return;
		clearTimeout(run.timer);
		running.delete(id);
		left.set(id, (left.get(id) ?? LIFETIME) - (Date.now() - run.from));
	};
	const time = () => {
		const waits = expanded || pressed || document.hidden;
		for (const toast of all()) {
			const id = idOf(toast);
			if (leaving.has(id)) continue;
			if (waits) pause(id);
			else if (!running.has(id)) running.set(id, { from: Date.now(), timer: setTimeout(() => go(toast), left.get(id) ?? LIFETIME) });
		}
	};
	const fan = (on: boolean) => {
		if (on === expanded) return;
		expanded = on;
		place();
		time();
	};
	/** A message goes: its change is sent, or taken back by `Undo`. */
	const go = (toast: HTMLElement, back = false) => {
		const id = idOf(toast);
		if (leaving.has(id)) return;
		leaving.add(id);
		pause(id);
		left.delete(id);
		toast.dataset.removed = 'true';
		place();
		setTimeout(() => {
			leaving.delete(id);
			el.dispatchEvent(new CustomEvent('atomictoastgone', { detail: id }));
		}, UNMOUNT);
		return back ? undo(id) : settle(id);
	};
	const click = ({ target }: MouseEvent) => {
		const button = (target as Element).closest('[data-close-button], [data-action]');
		if (button) void go(button.closest<HTMLElement>(TOAST)!, button.matches('[data-action]'));
	};

	/** What had the focus before the messages took it: it has it back as the focus leaves them, or they go. */
	let before: Element | null = null;
	const giveBack = () => {
		if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
		before = null;
	};
	let within = false;
	const focusIn = (event: FocusEvent) => {
		if (within) return;
		within = true;
		before = event.relatedTarget as Element | null;
	};
	const focusOut = (event: FocusEvent) => {
		// (One that is taken out with the focus in it is not left.)
		if (!within || el.contains(event.relatedTarget as Node | null) || (event.target as Element).closest('[data-removed="true"]')) return;
		within = false;
		giveBack();
	};

	const observer = new MutationObserver((changes) => {
		if (still && el.querySelector(TOAST)) still.remove();
		for (const { addedNodes } of changes) for (const node of addedNodes) {
			const toast = node instanceof Element ? (node.matches(TOAST) ? node : node.querySelector(TOAST)) : null;
			if (!(toast instanceof HTMLElement) || heights.has(toast)) continue;
			// A new message slides in (sonner's `data-mounted`), from where it stands before it is first looked at; those of the page before are there already.
			const comes = performance.now() - since >= 150;
			if (comes) toast.dataset.mounted = 'false';
			const { height } = toast.style;
			toast.style.height = 'auto';
			heights.set(toast, toast.getBoundingClientRect().height);
			toast.style.height = height;
			if (!comes) continue;
			void toast.offsetWidth;
			toast.dataset.mounted = 'true';
		}
		const now = all();
		if (now.length <= 1) expanded = false;
		if (!now.length) {
			pressed = false;
			if (within) giveBack();
			within = false;
		}
		place();
		time();
	});
	observer.observe(el, { childList: true, subtree: true });
	const theme = new MutationObserver(place);
	theme.observe(document.documentElement, { attributeFilter: ['class'] });

	const moved = ({ target }: MouseEvent) => {
		if ((target as Element).closest('[data-sonner-toaster]')) fan(true);
	};
	// Come from beside them, not from one that has just gone under the pointer.
	const over = (event: MouseEvent) => {
		const from = event.relatedTarget as Node | null;
		if (!from || (from.isConnected && !list()?.contains(from))) moved(event);
	};
	const out = ({ relatedTarget }: MouseEvent) => {
		if (!pressed && !list()?.contains(relatedTarget as Node | null)) fan(false);
	};

	let swipe: { toast: HTMLElement; x: number; y: number; at: number; axis?: 'x' | 'y'; by: number } | undefined;
	const down = (event: PointerEvent) => {
		const toast = (event.target as Element).closest<HTMLElement>(TOAST);
		if (!toast) return;
		pressed = true;
		time();
		if (event.button === 2) return;
		(event.target as Element).setPointerCapture(event.pointerId);
		if ((event.target as Element).tagName === 'BUTTON') return;
		toast.dataset.swiping = 'true';
		swipe = { toast, x: event.clientX, y: event.clientY, at: Date.now(), by: 0 };
	};
	const move = (event: PointerEvent) => {
		if (!swipe || getSelection()?.toString()) return;
		const [x, y] = [event.clientX - swipe.x, event.clientY - swipe.y];
		if (!swipe.axis && (Math.abs(x) > 1 || Math.abs(y) > 1)) swipe.axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
		// Down it goes with the finger, up it is held back; sideways it does not go.
		if (swipe.axis === 'y') {
			const held = y / (1.5 + Math.abs(y) / 20);
			swipe.by = y > 0 ? y : Math.abs(held) < Math.abs(y) ? held : y;
			if (swipe.by) swipe.toast.dataset.swiped = 'true';
		}
		swipe.toast.style.setProperty('--swipe-amount-x', '0px');
		swipe.toast.style.setProperty('--swipe-amount-y', `${swipe.by}px`);
	};
	const up = () => {
		if (!pressed) return;
		pressed = false;
		time();
		if (!swipe) return;
		const { toast, by, at } = swipe;
		swipe = undefined;
		if (by > 0 && (by >= SWIPE || by / (Date.now() - at) > 0.11)) {
			toast.dataset.swipeDirection = 'down';
			toast.dataset.swipeOut = 'true';
			void go(toast);
			return;
		}
		toast.style.setProperty('--swipe-amount-y', '0px');
		toast.dataset.swiped = toast.dataset.swiping = 'false';
	};
	const key = (event: KeyboardEvent) => {
		const ol = list();
		if (event.altKey && event.code === 'KeyT' && ol) {
			fan(true);
			ol.focus();
		} else if (event.code === 'Escape' && ol?.contains(document.activeElement)) fan(false);
	};

	el.addEventListener('click', click);
	el.addEventListener('focusin', focusIn);
	el.addEventListener('focusout', focusOut);
	el.addEventListener('mouseover', over);
	el.addEventListener('mousemove', moved);
	el.addEventListener('mouseout', out);
	el.addEventListener('pointerdown', down);
	el.addEventListener('pointermove', move);
	el.addEventListener('pointerup', up);
	document.addEventListener('keydown', key);
	document.addEventListener('visibilitychange', time);
	for (const toast of live.values()) el.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: toast }));
	return () => {
		observer.disconnect();
		theme.disconnect();
		document.removeEventListener('keydown', key);
		document.removeEventListener('visibilitychange', time);
		for (const id of [...running.keys()]) pause(id);
		const shown = live.size ? list() : null;
		still?.remove();
		if (!shown) return;
		still = document.createElement('div');
		still.setAttribute('aria-hidden', 'true');
		still.inert = true;
		still.append(shown.cloneNode(true));
		document.body.append(still);
		// Should the next page have none.
		const mine = still;
		setTimeout(() => mine.remove(), 500);
	};
};
