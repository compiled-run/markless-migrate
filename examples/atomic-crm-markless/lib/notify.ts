// ra-core's useNotify and the shadcn-admin-kit <Notification> (sonner) in one: a message (translated), a type, and for
// an undoable mutation the change itself, sent when the toast goes away and dropped if Undo is pressed.
import { t } from './i18n.ts';

export type ToastType = 'success' | 'error' | 'info' | 'warning';
export interface Toast {
	readonly id: number;
	readonly message: string;
	readonly type: ToastType;
	readonly undoable: boolean;
}

interface Pending {
	commit?: () => Promise<unknown> | void;
	undo?: () => Promise<unknown> | void;
}

let next = 1;
const pending = new Map<number, Pending>();
/** Toasts not yet closed: a page shown after a navigation shows them too (ra-core's notifications outlive a route). */
const live = new Map<number, Toast>();
/** While a change waits for its toast to go, leaving the page would lose it: the browser asks first, as ra-core has it. */
const ask = (event: BeforeUnloadEvent) => {
	event.preventDefault();
	event.returnValue = '';
};
function guardLeaving(): void {
	if (typeof window === 'undefined') return;
	if ([...pending.values()].some((p) => p.commit)) window.addEventListener('beforeunload', ask);
	else window.removeEventListener('beforeunload', ask);
}

/** The Toaster listens for this event on its own element (components/toaster.tsui). */
export const TOAST_EVENT = 'atomictoast';

export function notify(message: string, options: { type?: ToastType; messageArgs?: Record<string, unknown>; undoable?: boolean; commit?: () => Promise<unknown> | void; undo?: () => Promise<unknown> | void } = {}): number {
	const id = next++;
	if (options.commit || options.undo) pending.set(id, { commit: options.commit, undo: options.undo });
	guardLeaving();
	const toast: Toast = { id, message: t(message, { _: message, ...options.messageArgs }), type: options.type ?? 'info', undoable: Boolean(options.undoable) };
	live.set(id, toast);
	if (typeof document !== 'undefined') document.querySelector('[data-atomic-toaster]')?.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: toast }));
	return id;
}

/** Takes a message back that turned out not to be so; what it held is not sent. */
export function withdraw(id: number): void {
	live.delete(id);
	pending.delete(id);
	guardLeaving();
	document.querySelector('[data-atomic-toaster]')?.dispatchEvent(new CustomEvent('atomictoastgone', { detail: id }));
}

/** ra-core's word on a form submitted with an error in it (useNotifyIsFormInvalid). */
export const notifyInvalid = (): void => {
	notify('ra.message.invalid_form', { type: 'error' });
	// The form library puts the focus into the first field that is wrong. One marked before the press has it in the next frame (a
	// note's field shrinks without it), one marked by it once that is drawn.
	const focus = () => {
		const wrong = [...document.querySelectorAll<HTMLElement>('[aria-invalid="true"]')].find((field) => field.getClientRects().length);
		if (wrong !== document.activeElement) wrong?.focus();
	};
	requestAnimationFrame(focus);
	// Before it is drawn: the page does not show the message where it was scrolled to and then jump to the field.
	const marked = new MutationObserver(focus);
	marked.observe(document.body, { subtree: true, attributeFilter: ['aria-invalid'] });
	setTimeout(() => {
		marked.disconnect();
		focus();
	}, 50);
};

/** The toast went away (closed, timed out, or the page left): an undoable change is sent now. */
export async function settle(id: number): Promise<void> {
	live.delete(id);
	const p = pending.get(id);
	pending.delete(id);
	guardLeaving();
	await p?.commit?.();
}

export function undo(id: number): Promise<unknown> | void {
	live.delete(id);
	const p = pending.get(id);
	pending.delete(id);
	guardLeaving();
	return p?.undo?.();
}

/** What had the focus before a message's button took it: it has it back once the message is gone, as sonner does. */
let before: Element | null = null;
export const focusBack = (): void => {
	setTimeout(() => {
		if (document.activeElement === document.body && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
	}, 50);
};

/** A picture of the messages of the page left, until the next page has drawn them. */
let still: HTMLElement | undefined;
/** A toaster just shown takes the toasts still open (behaviour on its element). */
export const replayToasts = (el: HTMLElement) => {
	// A new message slides in (sonner's `data-mounted`); those of the page before are there already.
	const since = performance.now();
	new MutationObserver((changes) => {
		if (still && el.querySelector('[data-sonner-toast]')) still.remove();
		if (performance.now() - since < 150) return;
		for (const { addedNodes } of changes)
			for (const node of addedNodes) {
				const toast = node instanceof Element ? (node.matches('[data-sonner-toast]') ? node : node.querySelector('[data-sonner-toast]')) : null;
				if (!(toast instanceof HTMLElement)) continue;
				toast.dataset.mounted = 'false';
				void toast.offsetWidth;
				toast.dataset.mounted = 'true';
			}
	}).observe(el, { childList: true, subtree: true });
	el.addEventListener('focusin', (event) => {
		if (!el.contains(event.relatedTarget as Node | null)) before = event.relatedTarget as Element | null;
	});
	for (const toast of live.values()) el.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: toast }));
	return () => {
		const list = live.size ? el.querySelector('[data-sonner-toaster]') : null;
		still?.remove();
		if (!list) return;
		still = document.createElement('div');
		still.setAttribute('aria-hidden', 'true');
		still.inert = true;
		still.append(list.cloneNode(true));
		document.body.append(still);
		// Should the next page have none.
		const mine = still;
		setTimeout(() => mine.remove(), 500);
	};
};
