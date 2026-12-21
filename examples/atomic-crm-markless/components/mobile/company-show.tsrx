// /companies/:id/show on mobile: acrm/companies/CompanyShow.tsx, CompanyShowContentMobile: the header (back to the
// dashboard, "Company"), the logo and name, then the aside's sections as the phone shows them (AsideSection's larger
// titles): contact details, contacts (CompanyContactsMobile.tsx, by last name), address, context, additional information.
import { navigate } from '@markless/router';
import { Avatar } from '../avatar.tsrx';
import { ChevronLeftIcon, GlobeIcon, LinkedinIcon, PhoneIcon } from '../icons.tsrx';
import { MobileHeader } from './header.tsrx';
import type { companyPage } from '../../lib/company-show.ts';
import { button, separator } from '../../lib/ui.ts';

const H3 = 'text-lg font-semibold';

export function MobileCompanyShow({ view }: { view: Awaited<ReturnType<typeof companyPage>> }) @{
	<span style="display: contents;">
		<MobileHeader>
			<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'icon', 'rounded-full size-5 pr-2')} onClick={() => void navigate('/')}>
				<ChevronLeftIcon cls="size-6" />
				<span class="sr-only">Back</span>
			</button>
			<div class="flex flex-1">
				<a href="/"><h1 class="text-xl font-semibold">Company</h1></a>
			</div>
		</MobileHeader>
		<main class="max-w-screen-xl mx-auto pt-18 px-4 pb-24 min-h-screen overflow-y-auto" id="main-content">
			<div class="mb-6">
				<div class="flex items-center mb-4">
					<Avatar src={view.logo} first={view.initial} cls="w-10 h-10" fallbackCls="text-sm" />
					<div class="mx-3 flex-1">
						<h2 class="text-2xl font-bold">{view.name}</h2>
					</div>
				</div>
			</div>
			<div class="mb-6 text-sm" hidden={!view.hasInfo}>
				<h3 class={H3}>Contact details</h3>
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
			<div class="mb-6 text-sm" hidden={!view.hasContacts}>
				<h3 class={H3}>Contacts</h3>
				<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
				<div class="pt-2 flex flex-col">
					@for (const c of view.contacts; key c.id) {
						<a class="flex flex-row gap-4 items-center py-2 hover:bg-muted transition-colors" href={`/contacts/${c.id}/show`}>
							<Avatar src={c.avatar} first={c.first} second={c.last} cls="" fallbackCls="text-sm" />
							<div class="flex-1 min-w-0">
								<div class="flex justify-between gap-2">
									<div class="font-medium truncate">{c.name}</div>
									<div class="group relative inline-block mr-2" hidden={!c.hasStatus}>
										<span class="inline-block w-2.5 h-2.5 rounded-full" style={c.statusStyle}></span>
										<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{c.statusLabel}</div>
									</div>
								</div>
								<div class="text-muted-foreground truncate" hidden={!c.title}>{c.title}</div>
							</div>
						</a>
					}
				</div>
			</div>
			<div class="mb-6 text-sm" hidden={!view.hasAddress}>
				<h3 class={H3}>Address</h3>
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
				<h3 class={H3}>Context</h3>
				<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
				<div class="pt-2 flex flex-col gap-1">
					<span hidden={!view.sector}>Sector: {view.sector}</span>
					<span hidden={!view.hasSize}>Size:{' '}<span>{view.size}</span></span>
					<span hidden={!view.revenue}>Revenue:{' '}<span>{view.revenue}</span></span>
					<span hidden={!view.taxIdentifier}>Tax Identifier: <span>{view.taxIdentifier}</span></span>
				</div>
			</div>
			<div class="mb-6 text-sm">
				<h3 class={H3}>Additional information</h3>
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
		</main>
	</span>
}
