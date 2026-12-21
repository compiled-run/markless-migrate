// acrm/companies/CompanyAside.tsx: Edit (on the company's page) or Show and Delete (on its edit page), then contact
// details, address, context and additional information.
import { navigate } from '@markless/router';
import { EyeIcon, GlobeIcon, LinkedinIcon, PencilIcon, PhoneIcon, TrashIcon } from '../icons.tsrx';
import type { companyPage } from '../../lib/company-show.ts';
import { remove as removeRow } from '../../lib/data.ts';
import { notify } from '../../lib/notify.ts';
import { button, separator } from '../../lib/ui.ts';

const DELETE = 'h-6 cursor-pointer hover:bg-destructive/10! text-destructive! border-destructive! focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40';

export function CompanyAside({ link, view }: { link: string; view: Awaited<ReturnType<typeof companyPage>> }) @{
	const remove = () => {
		notify('ra.notification.deleted', { messageArgs: { smart_count: 1 }, undoable: true, commit: () => removeRow('companies', view.id) });
		void navigate('/companies');
	};

	<div class="hidden sm:block w-92 min-w-92 space-y-4">
		<div class="flex flex-row space-x-1">
			<a class={button('outline')} aria-label="Edit company" href={`/companies/${view.id}`} hidden={link !== 'edit'}>
				<PencilIcon />
				Edit company
			</a>
			<a class={button('outline')} aria-label="Show company" href={`/companies/${view.id}/show`} hidden={link === 'edit'}>
				<EyeIcon />
				Show company
			</a>
		</div>
		<div class="mb-6 text-sm" hidden={!view.hasInfo}>
			<h3 class="font-medium pb-1">Contact details</h3>
			<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
			<div class="pt-2 flex flex-col gap-1">
				<div class="flex flex-row items-center gap-1 min-h-[24px]" hidden={!view.hasWebsite}>
					<GlobeIcon cls="w-4 h-4" />
					<a class="underline hover:no-underline" href={view.websiteHref} target="_blank" rel="noopener">{view.website}</a>
				</div>
				<div class="flex flex-row items-center gap-1 min-h-[24px]" hidden={!view.linkedin}>
					<LinkedinIcon cls="w-4 h-4" />
					<a class="underline hover:no-underline" href={view.linkedin} target="_blank" rel="noopener noreferrer" title={view.linkedin}>LinkedIn</a>
				</div>
				<div class="flex flex-row items-center gap-1 min-h-[24px]" hidden={!view.phone}>
					<PhoneIcon cls="w-4 h-4" />
					<span>{view.phone}</span>
				</div>
			</div>
		</div>
		<div class="mb-6 text-sm" hidden={!view.hasAddress}>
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
		<div class="mb-6 text-sm">
			<h3 class="font-medium pb-1">Context</h3>
			<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
			<div class="pt-2 flex flex-col gap-1">
				<span hidden={!view.sector}>Sector: {view.sector}</span>
				<span hidden={!view.hasSize}>Size:{' '}<span>{view.size}</span></span>
				<span hidden={!view.revenue}>Revenue:{' '}<span>{view.revenue}</span></span>
				<span hidden={!view.taxIdentifier}>Tax Identifier: <span>{view.taxIdentifier}</span></span>
			</div>
		</div>
		<div class="mb-6 text-sm">
			<h3 class="font-medium pb-1">Additional information</h3>
			<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
			<div class="pt-2 flex flex-col gap-1">
				<p class="text-sm  mb-1" hidden={!view.description}>{view.description}</p>
				<div class="flex flex-col" hidden={!view.hasLinks}>
					@for (const l of view.links; key l.key) {
						<a class="text-sm underline hover:no-underline mb-1" href={l.href} target="_blank" rel="noopener noreferrer" title={l.title}>{l.text}</a>
					}
				</div>
				<div class="inline-flex text-sm text-muted-foreground mb-1" hidden={!view.followedBy}>{view.followedBy}</div>
				<p class="text-sm text-muted-foreground mb-1" hidden={!view.addedOn}>{view.addedOn}</p>
			</div>
		</div>
		<div class="mt-6 pt-6 border-t hidden sm:flex flex-col gap-2 items-start" hidden={link === 'edit'}>
			<button type="button" tabindex="0" data-slot="button" aria-label="Delete" class={button('outline', 'sm', DELETE)} onClick={remove}>
				<TrashIcon />
				Delete
			</button>
		</div>
	</div>
}
