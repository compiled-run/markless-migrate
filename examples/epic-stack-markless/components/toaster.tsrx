import { state } from '@markless/core';
import { showToast } from '../lib/toast.ts';
import type { Toast } from '../server/toast.ts';

/**
 * The original's toaster (sonner, top-center, with a close button): the one-time message a redirect left in the
 * en_toast cookie, shown for four seconds.
 */
export function Toaster({ toast }: { readonly toast: Toast | null }) @{
	let closed = state('');

	<section aria-label="Notifications alt+T" tabindex="-1" aria-live="polite" aria-relevant="additions text" aria-atomic="false">
		@if (toast && closed !== toast.id) {
			<ol
				dir="ltr"
				tabindex="-1"
				class="toaster group"
				data-sonner-toaster="true"
				data-sonner-theme="light"
				data-y-position="top"
				data-x-position="center"
				style="--front-toast-height: 74px; --width: 356px; --gap: 14px; --offset-top: 24px; --offset-right: 24px; --offset-bottom: 24px; --offset-left: 24px; --mobile-offset-top: 16px; --mobile-offset-right: 16px; --mobile-offset-bottom: 16px; --mobile-offset-left: 16px;"
			>
				<li
					tabindex="0"
					class="group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg"
					data-sonner-toast=""
					data-styled="true"
					data-mounted="false"
					data-promise="false"
					data-swiped="false"
					data-removed="false"
					data-visible="true"
					data-y-position="top"
					data-x-position="center"
					data-index="0"
					data-front="true"
					data-swiping="false"
					data-dismissible="true"
					data-type={toast.type === 'message' ? 'default' : toast.type}
					data-swipe-out="false"
					data-expanded="false"
					style="--index: 0; --toasts-before: 0; --z-index: 1; --offset: 0px; --initial-height: 74px;"
					attach={(li) => showToast(li, () => (closed = toast.id))}
				>
					<button aria-label="Close toast" data-disabled="false" data-close-button="true" class="" onClick={() => (closed = toast.id)}>
						<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
							<line x1="18" y1="6" x2="6" y2="18"></line>
							<line x1="6" y1="6" x2="18" y2="18"></line>
						</svg>
					</button>
					@if (toast.type === 'success') {
						<div data-icon="" class="">
							<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" height="20" width="20">
								<path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z" clip-rule="evenodd"></path>
							</svg>
						</div>
					} @else if (toast.type === 'error') {
						<div data-icon="" class="">
							<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" height="20" width="20">
								<path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-5a.75.75 0 01.75.75v4.5a.75.75 0 01-1.5 0v-4.5A.75.75 0 0110 5zm0 10a1 1 0 100-2 1 1 0 000 2z" clip-rule="evenodd"></path>
							</svg>
						</div>
					}
					<div data-content="" class="">
						@if (toast.title) {
							<div data-title="" class="">{toast.title}</div>
						}
						<div data-description="" class="group-[.toast]:text-muted-foreground">{toast.description}</div>
					</div>
				</li>
			</ol>
		}
	</section>
}
