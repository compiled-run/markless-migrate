// acrm/companies/CompanyAside.tsx: Edit (on the company's page) or Show and Delete (on its edit page), then contact
// details, address, context and additional information.
import { navigate } from '@markless/router';
import { EyeIcon } from '../icons/eye.tsrx';
import { GlobeIcon } from '../icons/globe.tsrx';
import { LinkedinIcon } from '../icons/linkedin.tsrx';
import { PencilIcon } from '../icons/pencil.tsrx';
import { PhoneIcon } from '../icons/phone.tsrx';
import { TrashIcon } from '../icons/trash.tsrx';
import type { companyPage } from '../../lib/company-show.ts';
import { remove as removeRow } from '../../lib/data.ts';
import { notify } from '../../lib/notify.ts';
import { button, separator } from '../../lib/ui.ts';
import { listAddress } from '../../lib/list-memory.ts';

const DELETE = 'h-6 cursor-pointer hover:bg-destructive/10! text-destructive! border-destructive! focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40';

export function CompanyAside({ link, view }: { link: string; view: Awaited<ReturnType<typeof companyPage>> }) @{
	const remove = () => {
		notify('ra.notification.deleted', { messageArgs: { smart_count: 1 }, undoable: true, commit: () => removeRow('companies', view.id) });
		void navigate(listAddress('/companies'));
	};

	<div class="hidden sm:block w-92 min-w-92 space-y-4">
		<div class="flex flex-row space-x-1">
			@if (link === 'edit') {
				<a class={button('outline')} aria-label="Edit company" href={`/companies/${view.id}`}>
					<PencilIcon />
					Edit company
				</a>
			}
			@if (link !== 'edit') {
				<a class={button('outline')} aria-label="Show company" href={`/companies/${view.id}/show`}>
					<EyeIcon />
					Show company
				</a>
			}
		</div>
		<div hidden={!view.hasInfo} class="mb-6 text-sm">
			<h3 class="font-medium pb-1">Contact details</h3>
			<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
			<div class="pt-2 flex flex-col gap-1">
				<div hidden={!view.hasWebsite} class="flex flex-row items-center gap-1 min-h-[24px]">
					<GlobeIcon cls="w-4 h-4" />
					<a class="underline hover:no-underline" href={view.websiteHref} target="_blank" rel="noopener">{view.website}</a>
				</div>
				<div hidden={!view.linkedin} class="flex flex-row items-center gap-1 min-h-[24px]">
					<LinkedinIcon cls="w-4 h-4" />
					<a class="underline hover:no-underline" href={view.linkedin} target="_blank" rel="noopener noreferrer" title={view.linkedin}>LinkedIn</a>
				</div>
				<div hidden={!view.phone} class="flex flex-row items-center gap-1 min-h-[24px]">
					<PhoneIcon cls="w-4 h-4" />
					<span>{view.phone}</span>
				</div>
			</div>
		</div>
		@if (view.hasAddress) {
			<div class="mb-6 text-sm">
				<h3 class="font-medium pb-1">Address</h3>
				<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
				<div class="pt-2 flex flex-col">
					<span>{view.address}</span>
					<span>{view.city}</span>
					<span>{view.zipcode}</span>
					<span>{view.stateAbbr}</span>
					<span>{view.country}</span>
				</div>
			</div>
		}
		<div class="mb-6 text-sm">
			<h3 class="font-medium pb-1">Context</h3>
			<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
			<div class="pt-2 flex flex-col gap-1">
				@if (view.sector) {
					<span>Sector: {view.sector}</span>
				}
				@if (view.hasSize) {
					<span>Size:{' '}<span>{view.size}</span></span>
				}
				@if (view.revenue) {
					<span>Revenue:{' '}<span>{view.revenue}</span></span>
				}
				@if (view.taxIdentifier) {
					<span>Tax Identifier: <span>{view.taxIdentifier}</span></span>
				}
			</div>
		</div>
		<div class="mb-6 text-sm">
			<h3 class="font-medium pb-1">Additional information</h3>
			<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
			<div class="pt-2 flex flex-col gap-1">
				@if (view.description) {
					<p class="text-sm  mb-1">{view.description}</p>
				}
				@if (view.hasLinks) {
					<div class="flex flex-col">
						@for (const l of view.links; key l.key) {
							<a class="text-sm underline hover:no-underline mb-1" href={l.href} target="_blank" rel="noopener noreferrer" title={l.title}>{l.text}</a>
						}
					</div>
				}
				@if (view.followedBy) {
					<div class="inline-flex text-sm text-muted-foreground mb-1">{view.followedBy}</div>
				}
				@if (view.addedOn) {
					<p class="text-sm text-muted-foreground mb-1">{view.addedOn}</p>
				}
			</div>
		</div>
		@if (link !== 'edit') {
			<div class="mt-6 pt-6 border-t hidden sm:flex flex-col gap-2 items-start">
				<button type="button" tabindex="0" data-slot="button" aria-label="Delete" class={button('outline', 'sm', DELETE)} onClick={remove}>
					<TrashIcon />
					Delete
				</button>
			</div>
		}
	</div>
}
