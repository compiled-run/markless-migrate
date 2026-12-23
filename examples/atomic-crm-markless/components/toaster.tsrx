// The original's <Notification> (shadcn-admin-kit over sonner, bottom-center, rich colors, close button): toasts
// stack at the bottom, go after 4 s (an undoable one sends its change then), and close by their button.
import { state } from '@markless/core';
import { focusBack, replayToasts, settle, undo, type Toast } from '../lib/notify.ts';
import { t } from '../lib/i18n.ts';

const DURATION = 4000;
const STYLE = '--front-toast-height: 53.5px; --width: 356px; --gap: 14px; --offset-top: 24px; --offset-right: 24px; --offset-bottom: 24px; --offset-left: 24px; --mobile-offset-top: 16px; --mobile-offset-right: 16px; --mobile-offset-bottom: 16px; --mobile-offset-left: 16px;';

export function Toaster() @{
	let toasts = state<Toast[]>([]);
	const close = (id: number) => {
		toasts = toasts.filter((x) => x.id !== id);
		void settle(id);
	};
	const add = (toast: Toast) => {
		if (toasts.some((x) => x.id === toast.id)) return;
		toasts = [toast, ...toasts];
		setTimeout(() => {
			if (toasts.some((x) => x.id === toast.id)) close(toast.id);
		}, DURATION);
	};
	const cancel = (id: number) => {
		toasts = toasts.filter((x) => x.id !== id);
		return undo(id);
	};

	<section aria-label="Notifications alt+T" tabindex="-1" aria-live="polite" aria-relevant="additions text" aria-atomic="false" data-react-aria-top-layer="true" data-atomic-toaster="" attach={replayToasts} onAtomictoast={(event: Event) => add((event as CustomEvent<Toast>).detail)} onAtomictoastgone={(event: Event) => (toasts = toasts.filter((x) => x.id !== (event as CustomEvent<number>).detail))}>
		@if (toasts.length) {
			<ol dir="ltr" tabindex="-1" data-sonner-toaster="true" data-sonner-theme="light" data-y-position="bottom" data-x-position="center" style={STYLE}>
				@for (const toast of toasts; key toast.id) {
					<li tabindex="0" class="" data-sonner-toast="" data-rich-colors="true" data-styled="true" data-mounted="true" data-promise="false" data-swiped="false" data-removed="false" data-visible={toasts.indexOf(toast) < 3 ? 'true' : 'false'} data-y-position="bottom" data-x-position="center" data-index={String(toasts.indexOf(toast))} data-front={toasts.indexOf(toast) === 0 ? 'true' : 'false'} data-swiping="false" data-dismissible="true" data-type={toast.type} data-swipe-out="false" data-expanded="false" style={`--index: ${toasts.indexOf(toast)}; --toasts-before: ${toasts.indexOf(toast)}; --z-index: ${toasts.length - toasts.indexOf(toast)}; --offset: 0px; --initial-height: 53.5px;`}>
						<button aria-label="Close toast" data-disabled="false" data-close-button="true" class="" onClick={() => {
							close(toast.id);
							focusBack();
						}}>
							<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
						</button>
						<div data-icon="" class="">
							@if (toast.type === 'error') {
								<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" height="20" width="20" aria-hidden="true"><path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z" clip-rule="evenodd"></path></svg>
							} @else {
								<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" height="20" width="20" aria-hidden="true"><path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clip-rule="evenodd"></path></svg>
							}
						</div>
						<div data-content="" class="">
							<div data-title="" class="">{toast.message}</div>
						</div>
						@if (toast.undoable) {
							<button data-button="true" data-action="true" class="" onClick={() => cancel(toast.id)}>{t('ra.action.undo')}</button>
						}
					</li>
				}
			</ol>
		}
	</section>
}
