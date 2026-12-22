// acrm/dashboard/DashboardStepper.tsx: the onboarding card shown while there is no contact (step 1) or no note (step 2).
// Import is out of scope (LOG Scope): "Import data", which onboarding.spec.ts looks for, says so.
// On mobile "Add contact" and "Add note" are buttons opening the contact and note sheets (components/mobile/layout.tsrx).
import { CircleCheckIcon } from '../icons/circle-check.tsrx';
import { CircleIcon } from '../icons/circle.tsrx';
import { ImportIcon } from '../icons/import.tsrx';
import { PlusIcon } from '../icons/plus.tsrx';
import { notify } from '../../lib/notify.ts';
import { button, card, cardContent, cn } from '../../lib/ui.ts';

export function Stepper({ step, contactId, contactName, mobile }: { step: number; contactId: number; contactName: string; mobile: boolean }) @{
	const openContact = () => document.querySelector('[data-contact-sheet]')?.dispatchEvent(new CustomEvent('opencontactsheet', { detail: null }));
	const openNote = () => document.querySelector('[data-note-sheet]')?.dispatchEvent(new CustomEvent('opennotesheet', { detail: { contactId, contactName } }));

	<div class="flex justify-center items-center" style={mobile ? undefined : 'height: calc(100dvh - 48px);'}>
		<div data-slot="card" data-size="default" class={card('w-full max-w-[600px]')}>
			<div data-slot="card-content" class={cardContent('px-6')}>
				<div class="flex flex-wrap items-center justify-between gap-y-4 mb-8">
					<div class="flex items-center gap-4">
						<h3 class="text-lg font-bold">What's next?</h3>
						<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'cursor-pointer')} onClick={() => notify('Importing data is not part of this version', { type: 'info' })}>
							<ImportIcon />
							Import data
						</button>
					</div>
					<div class="w-[150px]">
						<div data-slot="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={String(Math.round((step / 3) * 100))} class="flex flex-wrap gap-3 mb-2">
							<div data-slot="progress-track" class="relative flex h-1.5 w-full items-center overflow-x-hidden rounded-full bg-muted">
								<div data-slot="progress-indicator" class="h-full bg-primary transition-all" style={`width: ${(step / 3) * 100}%;`}></div>
							</div>
						</div>
						<div class="text-right text-sm">{`${step}/3 done`}</div>
					</div>
				</div>
				<div class="flex flex-col gap-12">
					<div class="flex gap-8 items-center">
						<CircleCheckIcon cls="text-green-600 w-5 h-5 shrink-0" />
						<h4 class="font-bold">Install Atomic CRM</h4>
					</div>
					<div class="flex gap-8 items-start">
						<span hidden={step <= 1}><CircleCheckIcon cls="text-green-600 w-5 h-5 mt-1 shrink-0" /></span>
						<span hidden={step > 1}><CircleIcon cls="text-muted-foreground w-5 h-5 mt-1 shrink-0" /></span>
						<div class="flex flex-col gap-4">
							<h4 class="font-bold">Add your first contact</h4>
							<div class="flex gap-8">
								@if (mobile) {
									<button type="button" tabindex="0" data-slot="button" class={button('default', 'default', 'w-fit gap-2')} onClick={openContact}>
										<PlusIcon cls="h-4 w-4" />
										Add contact
									</button>
								} @else {
									<a href="/contacts/create" class={button('default', 'default', 'w-fit')}>Add contact</a>
								}
							</div>
						</div>
					</div>
					<div class="flex gap-8 items-start">
						<CircleIcon cls="text-muted-foreground w-5 h-5 mt-1 shrink-0" />
						<div class="flex flex-col gap-4">
							<h4 class="font-bold">Add your first note</h4>
							<p>Go to a contact page and add a note</p>
							@if (mobile) {
								<button type="button" tabindex="0" data-slot="button" disabled={step < 2} data-disabled={(step < 2) ? '' : undefined} class={button('default', 'default', 'w-fit gap-2')} onClick={openNote}>
									<PlusIcon cls="h-4 w-4" />
									Add note
								</button>
							} @else {
								<a href={`/contacts/${contactId}/show`} aria-disabled={step < 2 ? 'true' : undefined} tabindex={step < 2 ? '-1' : undefined} class={button('default', 'default', cn('w-fit', step < 2 && 'pointer-events-none opacity-50'))}>Add note</a>
							}
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
}
