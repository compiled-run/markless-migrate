// /companies/:id/show on mobile: acrm/companies/CompanyShow.tsx, CompanyShowContentMobile: the header (back to the
// dashboard, "Company"), the logo and name, then the aside's sections as the phone shows them (AsideSection's larger
// titles): contact details, contacts (CompanyContactsMobile.tsx, by last name), address, context, additional information.
import { navigate } from '@markless/router';
import { Avatar } from '../avatar.tsrx';
import { ChevronLeftIcon } from '../icons/chevron-left.tsrx';
import { GlobeIcon } from '../icons/globe.tsrx';
import { LinkedinIcon } from '../icons/linkedin.tsrx';
import { PhoneIcon } from '../icons/phone.tsrx';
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
					<Avatar src={view.logo} logoOf={view.name} first={view.initial} cls="w-10 h-10" fallbackCls="text-sm" />
					<div class="mx-3 flex-1">
						<h2 class="text-2xl font-bold">{view.name}</h2>
					</div>
				</div>
			</div>
			<div hidden={!view.hasInfo} class="mb-6 text-sm">
				<h3 class={H3}>Contact details</h3>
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
			<div hidden={!view.hasContacts} class="mb-6 text-sm">
				<h3 class={H3}>Contacts</h3>
				<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
				<div class="pt-2 flex flex-col">
					@for (const c of view.contacts; key c.id) {
						<a class="flex flex-row gap-4 items-center py-2 hover:bg-muted transition-colors" href={`/contacts/${c.id}/show`}>
							<Avatar src={c.avatar} first={c.first} second={c.last} cls="w-10 h-10" fallbackCls="text-sm" />
							<div class="flex-1 min-w-0">
								<div class="flex justify-between gap-2">
									<div class="font-medium truncate">{c.name}</div>
									@if (c.hasStatus) {
										<div class="group relative inline-block mr-2">
											<span class="inline-block w-2.5 h-2.5 rounded-full" style={c.statusStyle}></span>
											<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{c.statusLabel}</div>
										</div>
									}
								</div>
								@if (c.title) {
									<div class="text-muted-foreground truncate">{c.title}</div>
								}
							</div>
						</a>
					}
				</div>
			</div>
			@if (view.hasAddress) {
				<div class="mb-6 text-sm">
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
			}
			<div class="mb-6 text-sm">
				<h3 class={H3}>Context</h3>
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
				<h3 class={H3}>Additional information</h3>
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
		</main>
	</span>
}
