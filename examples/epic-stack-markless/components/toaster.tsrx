import type { Toast } from '../server/toast.ts';

/**
 * The one-time message a redirect left in the en_toast cookie, handed to the toaster (lib/toast.ts, the original's
 * useToast in app/components/toaster.tsx), and the place toasts are shown in.
 */
export function Toaster({ toast }: { readonly toast: Toast | null }) @{
	<section aria-label="Notifications alt+T" tabindex="-1" aria-live="polite" aria-relevant="additions text" aria-atomic="false" data-toast={toast ? JSON.stringify(toast) : undefined}></section>
}
