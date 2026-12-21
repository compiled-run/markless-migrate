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
	undo?: () => void;
}

let next = 1;
const pending = new Map<number, Pending>();
/** Toasts not yet closed: a page shown after a navigation shows them too (ra-core's notifications outlive a route). */
const live = new Map<number, Toast>();
const STORE = 'atomic.toasts';
// A page reloaded to show the server's rows (lib/refresh.ts) shows the toasts still open too.
function store() {
	try {
		sessionStorage.setItem(STORE, JSON.stringify([...live.values()].filter((x) => !x.undoable)));
	} catch {
		// private mode: the toast shows on this page only
	}
}
function stored(): Toast[] {
	try {
		return JSON.parse(sessionStorage.getItem(STORE) ?? '[]') as Toast[];
	} catch {
		return [];
	}
}
/** The Toaster listens for this event on its own element (components/toaster.tsrx). */
export const TOAST_EVENT = 'atomictoast';

export function notify(message: string, options: { type?: ToastType; messageArgs?: Record<string, unknown>; undoable?: boolean; commit?: () => Promise<unknown> | void; undo?: () => void } = {}): number {
	const id = next++;
	if (options.commit || options.undo) pending.set(id, { commit: options.commit, undo: options.undo });
	const toast: Toast = { id, message: t(message, { _: message, ...options.messageArgs }), type: options.type ?? 'info', undoable: Boolean(options.undoable) };
	live.set(id, toast);
	if (typeof sessionStorage !== 'undefined') store();
	if (typeof document !== 'undefined') document.querySelector('[data-atomic-toaster]')?.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: toast }));
	return id;
}

/** The toast went away (closed, timed out, or the page left): an undoable change is sent now. */
export async function settle(id: number): Promise<void> {
	live.delete(id);
	store();
	const p = pending.get(id);
	pending.delete(id);
	await p?.commit?.();
}

export function undo(id: number): void {
	live.delete(id);
	store();
	const p = pending.get(id);
	pending.delete(id);
	p?.undo?.();
}

/** A toaster just shown takes the toasts still open (behaviour on its element). */
export const replayToasts = (el: HTMLElement) => {
	for (const toast of stored()) if (!live.has(toast.id)) {
		live.set(toast.id, toast);
		next = Math.max(next, toast.id + 1);
	}
	for (const toast of live.values()) el.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: toast }));
};
