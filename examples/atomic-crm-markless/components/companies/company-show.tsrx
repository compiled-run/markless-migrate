// /companies/:id/show[/contacts|/deals]: acrm/companies/CompanyShow.tsx (desktop): the company's logo and name, tabs
// (activity, its contacts, its deals: each tab is an address, as the original), and the aside (CompanyAside.tsx:
// edit, contact details, address, context, additional information). The contacts tab sorts by the address.
import { computed, state } from '@markless/core';
import { InBrowser } from '../in-browser.tsrx';
import { navigate } from '@markless/router';
import { ActivityLog } from '../activity-log.tsrx';
import { Avatar } from '../avatar.tsrx';
import { CompanyAside } from './company-aside.tsrx';
import { ArrowUpDownIcon } from '../icons/arrow-up-down.tsrx';
import { ChevronDownIcon } from '../icons/chevron-down.tsrx';
import { UserPlusIcon } from '../icons/user-plus.tsrx';
import { chooseTab } from '../../lib/at-once.ts';
import { placePopup } from '../../lib/behaviors.ts';
import { badge, button, card, cardContent, menu } from '../../lib/ui.ts';
import { companyTab } from '../../server/pages.ts';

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
	const page = computed(async () => ({ view: await companyTab(id, meId, tab, sort), sortLabel: `Sort by ${SORT_LABEL[sort.field] ?? sort.field} ${sort.order === 'ASC' ? 'ascending' : 'descending'}`, sortField: sort.field, sortOrder: sort.order }));
	let sortOpen = state(false);
	const go = (value: string) => {
		if (chooseTab(`company-tab-${value}`)) void navigate(value === 'activity' ? `/companies/${id}/show` : `/companies/${id}/show/${value}`, { scroll: false });
	};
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
							<Avatar src={page.view.logo} logoOf={page.view.name} first={page.view.initial} cls="w-10 h-10" fallbackCls="text-sm" />
							<h5 class="text-xl font-semibold ml-2 flex-1">{page.view.name}</h5>
						</div>
						<div data-orientation="horizontal" data-slot="tabs" class="group/tabs flex gap-2 data-horizontal:flex-col">
							<div data-orientation="horizontal" role="tablist" data-slot="tabs-list" data-variant="default" class={TABS_LIST}>
								<button type="button" data-orientation="horizontal" role="tab" aria-disabled="false" data-activation-direction="none" id="company-tab-activity" data-ahead={`/companies/${id}/show`} aria-controls={tab === 'activity' ? 'company-tab-panel' : undefined} aria-selected={tab === 'activity' ? 'true' : 'false'} data-active={tab === 'activity' ? '' : undefined} tabindex={tab === 'activity' ? '0' : '-1'} data-slot="tabs-trigger" class={TAB} onClick={() => go('activity')}>Activity</button>
								<button type="button" data-orientation="horizontal" role="tab" aria-disabled="false" data-activation-direction="none" id="company-tab-contacts" data-ahead={`/companies/${id}/show/contacts`} aria-controls={tab === 'contacts' ? 'company-tab-panel' : undefined} aria-selected={tab === 'contacts' ? 'true' : 'false'} data-active={tab === 'contacts' ? '' : undefined} tabindex={tab === 'contacts' ? '0' : '-1'} data-slot="tabs-trigger" class={TAB} onClick={() => go('contacts')}>{page.view.contactsTab}</button>
								@if (page.view.hasDeals) {
									<button type="button" data-orientation="horizontal" role="tab" aria-disabled="false" data-activation-direction="none" id="company-tab-deals" data-ahead={`/companies/${id}/show/deals`} aria-controls={tab === 'deals' ? 'company-tab-panel' : undefined} aria-selected={tab === 'deals' ? 'true' : 'false'} data-active={tab === 'deals' ? '' : undefined} tabindex={tab === 'deals' ? '0' : '-1'} data-slot="tabs-trigger" class={TAB} onClick={() => go('deals')}>{page.view.dealsTab}</button>
								}
							</div>
							@switch (tab) {
								@case 'contacts': {
									<div data-orientation="horizontal" role="tabpanel" id="company-tab-panel" aria-labelledby="company-tab-contacts" tabindex="0" data-slot="tabs-content" class="flex-1 text-sm outline-none">
										<div class="flex flex-col gap-4">
											<div class="flex flex-row justify-end space-x-2 mt-1">
												@if (page.view.hasContacts) {
													<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-haspopup="menu" aria-expanded={sortOpen ? 'true' : 'false'} id="company-contacts-sort" class={button('outline', 'sm', 'h-9')} onClick={() => {
														sortOpen = !sortOpen;
														if (sortOpen) placePopup('company-contacts-sort', 'company-contacts-sort-pos', 'bottom', 'start');
													}}>
														<ArrowUpDownIcon cls="h-4 w-4" />
														<span class="ml-2">{page.sortLabel}</span>
														<ChevronDownIcon cls="ml-2 h-4 w-4" />
													</button>
												}
												<a class={button('outline', 'sm', 'h-9 flex items-center gap-2')} href="/contacts/create">
													<UserPlusIcon cls="h-4 w-4" />
													Add contact
												</a>
											</div>
											<div hidden={!page.view.hasContacts} class="pt-0">
												@for (const c of page.view.contacts; key c.id) {
													<div class="p-0 text-sm">
														<a class="flex items-center justify-between hover:bg-muted py-2 transition-colors" href={`/contacts/${c.id}/show`}>
															<div class="mr-4">
																<Avatar src={c.avatar} first={c.first} second={c.last} cls="w-10 h-10" fallbackCls="text-sm" />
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
									<div data-orientation="horizontal" role="tabpanel" id="company-tab-panel" aria-labelledby="company-tab-deals" tabindex="0" data-slot="tabs-content" class="flex-1 text-sm outline-none">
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
									<div data-orientation="horizontal" role="tabpanel" id="company-tab-panel" aria-labelledby="company-tab-activity" tabindex="0" data-slot="tabs-content" class="flex-1 text-sm outline-none pt-2">
										<ActivityLog meId={meId} pageSize={20} companyId={id} />
									</div>
								}
							}
						</div>
					</div>
				</div>
			</div>
			<CompanyAside link="edit" view={page.view} />
			@if (sortOpen) {
				<div data-base-ui-portal="">
					<InBrowser />
					<div role="presentation" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (sortOpen = false)}></div>
					<div role="presentation" class="isolate z-50 outline-none" id="company-contacts-sort-pos">
						<div data-side="bottom" data-align="start" data-open="" tabindex="-1" role="menu" aria-labelledby="company-contacts-sort" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (sortOpen = false)}>
							@for (const s of SORT_FIELDS; key s.field) {
								<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} onClick={() => sortBy(s.field)}>
									{s.label}{' '}
									{page.sortField === s.field ? (page.sortOrder === 'ASC' ? 'descending' : 'ascending') : 'ascending'}
								</div>
							}
						</div>
					</div>
				</div>
			}
		</div>
	} @pending {
		<span></span>
	}
}
