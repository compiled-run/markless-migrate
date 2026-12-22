import type { Toast } from '../server/toast.ts';

/**
 * The one-time message a redirect left in the en_toast cookie, handed to the document's toaster (lib/toast.ts, the
 * original's useToast in app/components/toaster.tsx).
 */
export function Toaster({ toast }: { readonly toast: Toast | null }) @{
	<span hidden data-toast={toast ? JSON.stringify(toast) : undefined}></span>
}
