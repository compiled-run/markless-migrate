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
export const live = new Map<number, Toast>();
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
		// (A picker that opens a list is none it could give the focus to.)
		const wrong = [...document.querySelectorAll<HTMLElement>('[aria-invalid="true"]:not([role="combobox"][aria-haspopup="dialog"])')].find((field) => field.getClientRects().length);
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

/** The toast goes away (closed, timed out, or the page left): an undoable change is sent now. */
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
