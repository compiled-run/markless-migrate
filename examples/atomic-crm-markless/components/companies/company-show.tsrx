// /companies/:id/show[/contacts|/deals]: acrm/companies/CompanyShow.tsx (desktop): the company's logo and name, tabs
// (activity, its contacts, its deals: each tab is an address, as the original), and the aside (CompanyAside.tsx:
// edit, contact details, address, context, additional information). The contacts tab sorts by the address.
import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { ActivityLog } from '../activity-log.tsrx';
import { Avatar } from '../avatar.tsrx';
import { ArrowUpDownIcon, ChevronDownIcon, GlobeIcon, LinkedinIcon, PencilIcon, PhoneIcon, UserPlusIcon } from '../icons.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { companyPage } from '../../lib/company-show.ts';
import { badge, button, card, cardContent, menu, separator } from '../../lib/ui.ts';

const TAB = "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap text-foreground/60 transition-all group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-disabled:pointer-events-none aria-disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground group-data-[variant=default]/tabs-list:data-active:shadow-sm group-data-[variant=line]/tabs-list:data-active:shadow-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent data-active:bg-background data-active:text-foreground dark:data-active:border-input dark:data-active:bg-input/30 dark:data-active:text-foreground after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:bottom-[-5px] group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-right-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100";
const TABS_LIST = 'group/tabs-list items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-horizontal/tabs:h-9 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:rounded-none bg-muted grid w-full grid-cols-3';
const SORT_FIELDS = [
	{ field: 'last_name', label: 'Last name' },
	{ field: 'first_name', label: 'First name' },
	{ field: 'last_seen', label: 'Last seen' },
];
const SORT_LABEL: Record<string, string> = { last_name: 'last name', first_name: 'first name', last_seen: 'last seen' };

function sortOf(search: string): { field: string; order: 'ASC' | 'DESC' } {
	const q = new URLSearchParams(search);
	return { field: q.get('sort') ?? 'last_name', order: q.get('order') === 'DESC' ? 'DESC' : 'ASC' };
}

export function CompanyShowView({ companyId, tab, search, meId }: { companyId: string; tab: string; search: string; meId: number }) @{
	const id = Number(companyId);
	const sort = sortOf(search);
	const page = computed(async () => ({ view: await companyPage(id, meId, tab, sort), sortLabel: `Sort by ${SORT_LABEL[sort.field] ?? sort.field} ${sort.order === 'ASC' ? 'ascending' : 'descending'}`, sortField: sort.field, sortOrder: sort.order }));
	let sortOpen = state(false);
	const go = (value: string) => void navigate(value === 'activity' ? `/companies/${id}/show` : `/companies/${id}/show/${value}`, { scroll: false });
	const sortBy = (field: string) => {
		sortOpen = false;
		const current = sortOf(location.search);
		const order = current.field === field ? (current.order === 'ASC' ? 'DESC' : 'ASC') : 'ASC';
		void navigate(`/companies/${id}/show/contacts?sort=${field}&order=${order}`, { scroll: false });
	};

	@try {
		<div class="mt-2 flex pb-2 gap-8">
			<div class="flex-1">
				<div data-slot="card" data-size="default" class={card()}>
					<div data-slot="card-content" class={cardContent()}>
						<div class="flex mb-3">
							<Avatar src={page.view.logo} first={page.view.initial} cls="w-10 h-10" fallbackCls="text-sm" />
							<h5 class="text-xl font-semibold ml-2 flex-1">{page.view.name}</h5>
						</div>
						<div data-orientation="horizontal" data-slot="tabs" class="group/tabs flex gap-2 data-horizontal:flex-col">
							<div data-orientation="horizontal" role="tablist" data-slot="tabs-list" data-variant="default" class={TABS_LIST}>
								<button type="button" data-orientation="horizontal" role="tab" aria-selected={tab === 'activity' ? 'true' : 'false'} data-active={tab === 'activity' ? '' : undefined} tabindex={tab === 'activity' ? '0' : '-1'} data-slot="tabs-trigger" class={TAB} onClick={() => go('activity')}>Activity</button>
								<button type="button" data-orientation="horizontal" role="tab" aria-selected={tab === 'contacts' ? 'true' : 'false'} data-active={tab === 'contacts' ? '' : undefined} tabindex={tab === 'contacts' ? '0' : '-1'} data-slot="tabs-trigger" class={TAB} onClick={() => go('contacts')}>{page.view.contactsTab}</button>
								<button type="button" data-orientation="horizontal" role="tab" aria-selected={tab === 'deals' ? 'true' : 'false'} data-active={tab === 'deals' ? '' : undefined} tabindex={tab === 'deals' ? '0' : '-1'} data-slot="tabs-trigger" class={TAB} hidden={!page.view.hasDeals} onClick={() => go('deals')}>{page.view.dealsTab}</button>
							</div>
							@switch (tab) {
								@case 'contacts': {
									<div data-orientation="horizontal" role="tabpanel" tabindex="0" data-slot="tabs-content" class="flex-1 text-sm outline-none">
										<div class="flex flex-col gap-4">
											<div class="flex flex-row justify-end space-x-2 mt-1">
												<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-haspopup="menu" aria-expanded={sortOpen ? 'true' : 'false'} id="company-contacts-sort" class={button('outline', 'sm', 'h-9')} hidden={!page.view.hasContacts} onClick={() => {
													sortOpen = !sortOpen;
													if (sortOpen) placePopup('company-contacts-sort', 'company-contacts-sort-pos', 'bottom', 'start');
												}}>
													<ArrowUpDownIcon cls="h-4 w-4" />
													<span class="ml-2">{page.sortLabel}</span>
													<ChevronDownIcon cls="ml-2 h-4 w-4" />
												</button>
												<a class={button('outline', 'sm', 'h-9 flex items-center gap-2')} href="/contacts/create">
													<UserPlusIcon cls="h-4 w-4" />
													Add contact
												</a>
											</div>
											<div class="pt-0" hidden={!page.view.hasContacts}>
												@for (const c of page.view.contacts; key c.id) {
													<div class="p-0 text-sm">
														<a class="flex items-center justify-between hover:bg-muted py-2 transition-colors" href={`/contacts/${c.id}/show`}>
															<div class="mr-4">
																<Avatar src={c.avatar} first={c.first} second={c.last} cls="" fallbackCls="text-sm" />
															</div>
															<div class="flex-1 min-w-0">
																<div class="font-medium">{c.name}</div>
																<div class="text-sm text-muted-foreground">
																	{c.subtitle}
																	{'\u00a0 \u00a0'}
																	<div class="inline-block">
																		<span>
																			<div class="flex gap-2">
																				@for (const tag of c.tags; key tag.id) {
																					<span data-slot="badge" data-variant="outline" class={badge('outline', 'text-black font-normal')} style={tag.style}>{tag.name}</span>
																				}
																			</div>
																		</span>
																	</div>
																</div>
															</div>
															<div class="text-right" hidden={!c.hasLastSeen}>
																<div class="text-sm text-muted-foreground">
																	{c.lastActivity}{' '}
																	<div class="group relative inline-block mr-2" hidden={!c.hasStatus}>
																		<span class="inline-block w-2.5 h-2.5 rounded-full" style={c.statusStyle}></span>
																		<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{c.statusLabel}</div>
																	</div>
																</div>
															</div>
														</a>
													</div>
												}
											</div>
										</div>
									</div>
								}
								@case 'deals': {
									<div data-orientation="horizontal" role="tabpanel" tabindex="0" data-slot="tabs-content" class="flex-1 text-sm outline-none">
										<div>
											<div>
												@for (const d of page.view.deals; key d.id) {
													<div class="p-0 text-sm">
														<a class="flex items-center justify-between hover:bg-muted py-2 px-4 transition-colors" href={`/deals/${d.id}/show`}>
															<div class="flex-1 min-w-0">
																<div class="font-medium">{d.name}</div>
																<div class="text-sm text-muted-foreground">{d.line}</div>
															</div>
															<div class="text-right">
																<div class="text-sm text-muted-foreground">{d.lastActivity}{' '}</div>
															</div>
														</a>
													</div>
												}
											</div>
										</div>
									</div>
								}
								@default: {
									<div data-orientation="horizontal" role="tabpanel" tabindex="0" data-slot="tabs-content" class="flex-1 text-sm outline-none pt-2">
										<ActivityLog meId={meId} pageSize={20} companyId={id} />
									</div>
								}
							}
						</div>
					</div>
				</div>
			</div>
			<div class="hidden sm:block w-92 min-w-92 space-y-4">
				<div class="flex flex-row space-x-1">
					<a class={button('outline')} aria-label="Edit company" href={`/companies/${id}`}>
						<PencilIcon />
						Edit company
					</a>
				</div>
				<div class="mb-6 text-sm" hidden={!page.view.hasInfo}>
					<h3 class="font-medium pb-1">Contact details</h3>
					<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
					<div class="pt-2 flex flex-col gap-1">
						<div class="flex flex-row items-center gap-1 min-h-[24px]" hidden={!page.view.hasWebsite}>
							<GlobeIcon cls="w-4 h-4" />
							<a class="underline hover:no-underline" href={page.view.websiteHref} target="_blank" rel="noopener">{page.view.website}</a>
						</div>
						<div class="flex flex-row items-center gap-1 min-h-[24px]" hidden={!page.view.linkedin}>
							<LinkedinIcon cls="w-4 h-4" />
							<a class="underline hover:no-underline" href={page.view.linkedin} target="_blank" rel="noopener noreferrer" title={page.view.linkedin}>LinkedIn</a>
						</div>
						<div class="flex flex-row items-center gap-1 min-h-[24px]" hidden={!page.view.phone}>
							<PhoneIcon cls="w-4 h-4" />
							<span>{page.view.phone}</span>
						</div>
					</div>
				</div>
				<div class="mb-6 text-sm" hidden={!page.view.hasAddress}>
					<h3 class="font-medium pb-1">Address</h3>
					<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
					<div class="pt-2 flex flex-col">
						<span>{page.view.address}</span>
						<span>{page.view.city}</span>
						<span>{page.view.zipcode}</span>
						<span>{page.view.stateAbbr}</span>
						<span>{page.view.country}</span>
					</div>
				</div>
				<div class="mb-6 text-sm">
					<h3 class="font-medium pb-1">Context</h3>
					<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
					<div class="pt-2 flex flex-col gap-1">
						<span hidden={!page.view.sector}>Sector: {page.view.sector}</span>
						<span hidden={!page.view.hasSize}>Size:{' '}<span>{page.view.size}</span></span>
						<span hidden={!page.view.revenue}>Revenue:{' '}<span>{page.view.revenue}</span></span>
						<span hidden={!page.view.taxIdentifier}>Tax Identifier: <span>{page.view.taxIdentifier}</span></span>
					</div>
				</div>
				<div class="mb-6 text-sm">
					<h3 class="font-medium pb-1">Additional information</h3>
					<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
					<div class="pt-2 flex flex-col gap-1">
						<p class="text-sm  mb-1" hidden={!page.view.description}>{page.view.description}</p>
						<div class="flex flex-col" hidden={!page.view.hasLinks}>
							@for (const l of page.view.links; key l.key) {
								<a class="text-sm underline hover:no-underline mb-1" href={l.href} target="_blank" rel="noopener noreferrer" title={l.title}>{l.text}</a>
							}
						</div>
						<div class="inline-flex text-sm text-muted-foreground mb-1" hidden={!page.view.followedBy}>{page.view.followedBy}</div>
						<p class="text-sm text-muted-foreground mb-1" hidden={!page.view.addedOn}>{page.view.addedOn}</p>
					</div>
				</div>
			</div>
			<div data-base-ui-portal="" hidden={!sortOpen}>
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (sortOpen = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="company-contacts-sort-pos">
					<div tabindex="-1" role="menu" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (sortOpen = false)}>
						@for (const s of SORT_FIELDS; key s.field) {
							<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} onClick={() => sortBy(s.field)}>
								{s.label}{' '}
								{page.sortField === s.field ? (page.sortOrder === 'ASC' ? 'descending' : 'ascending') : 'ascending'}
							</div>
						}
					</div>
				</div>
			</div>
		</div>
	} @pending {
		<span></span>
	}
}
