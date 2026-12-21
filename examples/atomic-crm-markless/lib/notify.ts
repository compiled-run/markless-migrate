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
/** The Toaster listens for this event on its own element (components/toaster.tsrx). */
export const TOAST_EVENT = 'atomictoast';

export function notify(message: string, options: { type?: ToastType; messageArgs?: Record<string, unknown>; undoable?: boolean; commit?: () => Promise<unknown> | void; undo?: () => void } = {}): number {
	const id = next++;
	if (options.commit || options.undo) pending.set(id, { commit: options.commit, undo: options.undo });
	const toast: Toast = { id, message: t(message, { _: message, ...options.messageArgs }), type: options.type ?? 'info', undoable: Boolean(options.undoable) };
	if (typeof document !== 'undefined') document.querySelector('[data-atomic-toaster]')?.dispatchEvent(new CustomEvent(TOAST_EVENT, { detail: toast }));
	return id;
}

/** The toast went away (closed, timed out, or the page left): an undoable change is sent now. */
export async function settle(id: number): Promise<void> {
	const p = pending.get(id);
	pending.delete(id);
	await p?.commit?.();
}

export function undo(id: number): void {
	const p = pending.get(id);
	pending.delete(id);
	p?.undo?.();
}
