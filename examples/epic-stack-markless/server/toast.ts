import { createId as cuid } from '@paralleldrive/cuid2';
import { z } from 'zod';
import { combineHeaders, redirect } from './http.ts';
import { toastSessionStorage } from './sessions.ts';

const ToastSchema = z.object({
	description: z.string(),
	id: z.string().default(() => cuid()),
	title: z.string().optional(),
	type: z.enum(['message', 'success', 'error']).default('message'),
});

export type Toast = z.infer<typeof ToastSchema>;
export type ToastInput = z.input<typeof ToastSchema>;

export async function redirectWithToast(url: string, toast: ToastInput, init?: ResponseInit) {
	return redirect(url, { ...init, headers: combineHeaders(init?.headers, await createToastHeaders(toast)) });
}

export async function createToastHeaders(toastInput: ToastInput) {
	const session = await toastSessionStorage.getSession();
	session.flash('toast', ToastSchema.parse(toastInput));
	return new Headers({ 'set-cookie': await toastSessionStorage.commitSession(session) });
}

/**
 * A page the router loads ahead of a press, while a toast waits for the page that is really shown next. The original's router asks for
 * no page before it is wanted. Such an answer leaves the toast's cookie alone and is not kept (middleware/request.ts), so the
 * visit asks again.
 */
export const aheadOfToast = (request: Request) =>
	request.headers.get('purpose') === 'prefetch' && /(?:^|;\s*)en_toast=[^;]/.test(request.headers.get('cookie') ?? '');

export async function getToast(request: Request) {
	const session = await toastSessionStorage.getSession(request.headers.get('cookie'));
	const result = ToastSchema.safeParse(session.get('toast'));
	const toast = result.success ? result.data : null;
	return { toast, setCookie: toast && !aheadOfToast(request) ? await toastSessionStorage.destroySession(session) : null };
}
