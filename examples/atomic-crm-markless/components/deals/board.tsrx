// /deals: acrm/deals/DealList.tsx (desktop): the list toolbar, the search and account manager filters, then the
// board (DealListContent.tsx: one column per stage, cards in index order) or, with no deal and no filter, DealEmpty.
// The board follows its address: a filter navigates and the server renders the columns (LOG M11). A card opens
// the deal's dialog. The pages for /deals/create and /deals/:id/show draw their dialog over this board.
import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { Avatar } from '../avatar.tsrx';
import { CheckIcon } from '../icons/check.tsrx';
import { ChevronsUpDownIcon } from '../icons/chevrons-up-down.tsrx';
import { CircleMinusIcon } from '../icons/circle-minus.tsrx';
import { DownloadIcon } from '../icons/download.tsrx';
import { FunnelIcon } from '../icons/funnel.tsrx';
import { PlusIcon } from '../icons/plus.tsrx';
import { SearchIcon } from '../icons/search.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { FilterCategories } from './filter-categories.tsrx';
import { FilterCompany } from './filter-company.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { dragDeals, updateDealStage } from '../../lib/deal-drag.ts';
import { refresh } from '../../lib/refresh.ts';
import { dealsBoard, DEAL_DEFAULTS } from '../../lib/deals.ts';
import { ListSearch } from '../list-search.tsrx';
import { exportList } from '../../lib/export.ts';
import { goTo, readParams } from '../../lib/list-params.ts';
import { activeSales } from '../../lib/sales.ts';
import { button, cn, command, dialog, input, menu } from '../../lib/ui.ts';
import { boardAddress } from '../../lib/data.ts';
import { focusSoon } from '../../lib/popups.ts';

const CARD = 'group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl bg-card text-sm text-card-foreground ring-1 ring-foreground/10 [--card-spacing:--spacing(6)] has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(4)] *:[img:first-child]:rounded-t-xl *:[img:last-child]:rounded-b-xl py-3 transition-all duration-200 shadow-sm hover:shadow-md';
const TRIGGER = 'w-full justify-between h-auto py-1.75 font-normal';
const HIDE = 'hide-filter h-9 w-9 cursor-pointer mt-auto';
const FILTER_ITEM = 'new-filter-item flex items-center px-2 py-1.5 text-sm cursor-pointer hover:bg-accent rounded-sm';
const EMPTY_STYLE = 'height: calc(100dvh - 48px);';

/** `behind`: under a deal's dialog, whose address says nothing of the board; it stays as it was left. */
export function DealsBoard({ search, behind }: { search: string; behind?: boolean }) @{
	const page = computed(async () => {
		const address = behind ? await boardAddress() : search;
		const [board, sales] = await Promise.all([dealsBoard(address), activeSales()]);
		const manager = sales.find((s) => s.value === String(board.params.filter.sales_id ?? ''));
		return { board, sales, managerLabel: manager?.label ?? '', managerValue: manager?.value ?? '', hasManager: Boolean(manager), q: String(board.params.filter.q ?? '') };
	});
	let managerOpen = state(false);
	let managerQuery = state('');
	let archivedOpen = state(false);
	let filterMenu = state(false);
	// FilterButton: showing a filter adds it to `displayedFilters`; hiding it also drops its value
	const toggleFilter = (key: string) => {
		filterMenu = false;
		const p = current();
		const shown = { ...(p.displayedFilters ?? {}) };
		const filter = { ...p.filter };
		if (shown[key]) {
			delete shown[key];
			delete filter[key];
		} else shown[key] = true;
		void goTo('/deals', { ...p, displayedFilters: shown, filter, page: 1 });
	};
	const hideFilter = (key: string) => {
		const p = current();
		const shown = { ...(p.displayedFilters ?? {}) };
		const filter = { ...p.filter };
		delete shown[key];
		delete filter[key];
		void goTo('/deals', { ...p, displayedFilters: shown, filter, page: 1 });
	};
	const current = () => readParams(search, DEAL_DEFAULTS);
	const setFilter = (key: string, value: unknown) => {
		const p = current();
		const filter = { ...p.filter };
		if (value === undefined || value === '') delete filter[key];
		else filter[key] = value;
		void goTo('/deals', { ...p, filter, page: 1 });
	};
	const pickManager = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[data-value]');
		if (!item) return;
		managerOpen = false;
		setFilter('sales_id', item.dataset.value ? Number(item.dataset.value) : undefined);
	};
	const open = (id: number) => void navigate(`/deals/${id}/show`, { scroll: false });

	@try {
		<span style="display: contents;">
			<div class="flex justify-between items-start flex-wrap gap-2 my-2">
				<h2 class="text-2xl font-bold tracking-tight mb-2"></h2>
				<div class="flex flex-auto justify-end items-end gap-2 whitespace-nowrap">
					<div class="inline-block">
						<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-haspopup="true" aria-expanded={filterMenu ? 'true' : 'false'} id="deals-add-filter" class={button('outline', 'default', 'add-filter')} onClick={() => {
							filterMenu = !filterMenu;
							if (filterMenu) placePopup('deals-add-filter', 'deals-add-filter-pos', 'bottom', 'start');
						}}>
							<FunnelIcon cls="h-4 w-4" />
							Add filter
						</button>
					</div>
					<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'cursor-pointer')} disabled={page.board.total === 0} onClick={() => void exportList('deals', current(), { 'archived_at@is': null })}>
						<DownloadIcon />
						Export
					</button>
					<a class={button('outline')} aria-label="New Deal" href="/deals/create">
						<PlusIcon />
						New Deal
					</a>
				</div>
			</div>
			<form class="flex flex-row justify-start items-end gap-x-2 gap-y-3 pointer-events-none flex-wrap [&_.form-helper-text]:hidden" onSubmit={(event: SubmitEvent) => event.preventDefault()} onListsearch={(event: Event) => setFilter('q', (event as CustomEvent<string>).detail)} onFilterset={(event: Event) => {
				const d = (event as CustomEvent<{ key: string; value: unknown }>).detail;
				setFilter(d.key, d.value);
			}}>
				<div data-source="q" class="filter-field flex flex-row pointer-events-auto gap-2 relative">
					<ListSearch id="deals-q" q={page.q} placeholder="Search" />
				</div>
				@if (page.board.showCompany) {
					<div data-source="company_id" class="filter-field flex flex-row pointer-events-auto gap-2 relative">
						<FilterCompany selectedName={page.board.companyFilterName} />
						<button type="button" tabindex="0" data-slot="button" data-key="company_id" title="Remove this filter" class={button('ghost', 'sm', HIDE)} onClick={() => hideFilter('company_id')}>
							<CircleMinusIcon cls="h-4 w-4" />
						</button>
					</div>
				}
				@if (page.board.showCategories) {
					<div data-source="categories@ov" class="filter-field flex flex-row pointer-events-auto gap-2 relative">
						<FilterCategories choices={page.board.categoryChoices} selected={page.board.categoriesFilter} />
						<button type="button" tabindex="0" data-slot="button" data-key="categories@ov" title="Remove this filter" class={button('ghost', 'sm', HIDE)} onClick={() => hideFilter('categories@ov')}>
							<CircleMinusIcon cls="h-4 w-4" />
						</button>
					</div>
				}
				<div data-source="sales_id" class="filter-field flex flex-row pointer-events-auto gap-2 relative">
					<div data-slot="form-item" class="grid gap-2" role="group">
						<div class="relative">
							<button type="button" tabindex="0" data-slot="form-control" id="deals-manager" role="combobox" aria-expanded={managerOpen ? 'true' : 'false'} aria-label="Account manager" data-base-ui-click-trigger="" aria-haspopup="dialog" aria-invalid="false" class={button('outline', 'default', TRIGGER)} onClick={() => {
								managerOpen = !managerOpen;
								if (managerOpen) placePopup('deals-manager', 'deals-manager-pos', 'bottom', 'start');
							focusSoon('#deals-manager-search');
							}}>
								<div class="min-w-0 flex flex-1 items-center gap-2 overflow-hidden text-left">
									@if (!page.hasManager) {
										<span class="text-muted-foreground">Account manager</span>
									}
									@if (page.hasManager) {
										<span class="truncate">{page.managerLabel}</span>
									}
								</div>
								<ChevronsUpDownIcon cls="ml-2 h-4 w-4 shrink-0 opacity-50" />
							</button>
						</div>
					</div>
					@if (managerOpen) {
						<div data-base-ui-portal="">
							<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (managerOpen = false)}></div>
							<div role="presentation" class="isolate z-50 outline-none" id="deals-manager-pos">
								<div role="dialog" data-open="" data-side="bottom" data-slot="popover-content" class={command.popup} tabindex="-1" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (managerOpen = false)}>
									<div data-slot="command" class={command.root}>
										<label cmdk-label="" for="deals-manager-search" id="deals-manager-search-label" style="position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;"></label>
										<div data-slot="command-input-wrapper" class="p-1 pb-0">
											<div data-slot="input-group" role="group" class={command.field}>
												<input data-slot="command-input" autocomplete="off" class={command.input} cmdk-input="" id="deals-manager-search" aria-labelledby="deals-manager-search-label" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" placeholder="Search..." value={managerQuery} onInput={(event: InputEvent) => (managerQuery = (event.target as HTMLInputElement).value)} />
												<div role="group" data-slot="input-group-addon" data-align="inline-start" class={command.addon}>
													<SearchIcon cls="size-4 shrink-0 opacity-50" />
												</div>
											</div>
										</div>
										<div data-slot="command-list" role="listbox" tabindex="-1" aria-label="Suggestions" cmdk-list="" class={command.list} onClick={pickManager}>
											<div data-slot="command-group" class={command.group} cmdk-group="" role="presentation">
												<div cmdk-group-items="" role="group">
													@if (page.hasManager) {
														<div role="option" data-slot="command-item" cmdk-item="" class={command.item} data-value="">Clear</div>
													}
													@for (const s of page.sales; key s.value) {
														<div role="option" data-slot="command-item" cmdk-item="" class={command.item} data-value={s.value} hidden={!s.label.toLowerCase().includes(managerQuery.toLowerCase())}><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class={s.value === page.managerValue ? 'lucide lucide-check mr-2 h-4 w-4 opacity-100' : 'lucide lucide-check mr-2 h-4 w-4 opacity-0'} aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>{s.label}</div>
													}
												</div>
											</div>
										</div>
									</div>
								</div>
							</div>
						</div>
					}
				</div>
			</form>
			@if (filterMenu) {
				<div data-base-ui-portal="">
					<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (filterMenu = false)}></div>
					<div role="presentation" class="isolate z-50 outline-none" id="deals-add-filter-pos">
						<div data-side="bottom" data-align="start" data-open="" tabindex="-1" role="menu" aria-labelledby="deals-add-filter" data-slot="dropdown-menu-content" class={menu.content('w-56')} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (filterMenu = false)}>
							<div class={FILTER_ITEM} data-key="company_id" role="menuitemcheckbox" aria-checked={page.board.showCompany ? 'true' : 'false'} onClick={() => toggleFilter('company_id')}>
								<div class="flex items-center justify-center w-4 h-4 mr-2">@if (page.board.showCompany) { <span><CheckIcon cls="h-4 w-4" /></span> }</div>
								<div><span>Company</span></div>
							</div>
							<div class={FILTER_ITEM} data-key="categories@ov" role="menuitemcheckbox" aria-checked={page.board.showCategories ? 'true' : 'false'} onClick={() => toggleFilter('categories@ov')}>
								<div class="flex items-center justify-center w-4 h-4 mr-2">@if (page.board.showCategories) { <span><CheckIcon cls="h-4 w-4" /></span> }</div>
								<div><span>Categories</span></div>
							</div>
						</div>
					</div>
				</div>
			}
			<div class="my-2">
				@if (page.board.empty) {
					<div class="flex flex-col justify-center items-center gap-12" style={EMPTY_STYLE}>
						<img src="/img/empty.svg" alt="No deals found" />
						@if (page.board.hasContacts) {
							<div class="flex flex-col items-center gap-0">
								<h3 class="text-lg font-bold">No deals found</h3>
								<p class="text-sm text-center text-muted-foreground mb-4">It seems your deal list is empty.</p>
							</div>
						}
						@if (page.board.hasContacts) {
							<div class="flex space-x-8">
								<a class={button('outline')} aria-label="Create deal" href="/deals/create">
									<PlusIcon />
									Create deal
								</a>
							</div>
						}
						@if (!page.board.hasContacts) {
							<div class="flex flex-col items-center gap-0">
								<h3 class="text-lg font-bold">No deals found</h3>
								<p class="text-sm text-center text-muted-foreground mb-4">
									It seems your contact list is empty.
									<br />
									<a href="/contacts/create" class="hover:underline">Add your first contact</a>{' '}
									before creating a deal.
								</p>
							</div>
						}
					</div>
				}
				@if (!page.board.empty) {
					<div class="w-full" attach={dragDeals} onDealmove={(event: Event) => {
						const d = (event as CustomEvent<{ deal: number; from: string; to: string; at: number | null }>).detail;
						void updateDealStage(d.deal, d.from, d.to, d.at).then(() => refresh());
					}}>
						<div class="flex gap-4">
							@for (const column of page.board.columns; key column.stage) {
								<div class="flex-1 pb-8">
									<div class="flex flex-col items-center">
										<h3 class="text-base font-medium">{column.label}</h3>
										<p class="text-sm text-muted-foreground">{column.total}</p>
									</div>
									<div data-rfd-droppable-id={column.stage} class="flex flex-col rounded-2xl mt-2 gap-2 ">
										@for (const deal of column.deals; key deal.id) {
											<div class="cursor-pointer" style="cursor: grab;" data-rfd-draggable-id={String(deal.id)} tabindex="0" role="button" draggable="false" onClick={() => open(deal.id)}>
												<div data-slot="card" data-size="default" class={CARD}>
													<div data-slot="card-content" class="gap-3 px-3 flex flex-col">
														<div class="flex-1 flex">
															<p class="flex-1 text-sm font-medium mb-2">
																<span hidden={!deal.hasCompany}>{deal.companyName}</span>
																{deal.line}
																{deal.title}
															</p>
															<span hidden={!deal.hasCompany}>
																<Avatar src={deal.companyLogo} first={deal.companyInitial} cls="w-[20px] h-[20px]" fallbackCls="text-xs" />
															</span>
														</div>
														<p class="text-xs text-muted-foreground">
															<span>{deal.amount}</span>
															{deal.separator}
															{deal.categories}
														</p>
													</div>
												</div>
											</div>
										}
									</div>
								</div>
							}
						</div>
					</div>
				}
				@if (page.board.archivedCount) {
					<div class="w-full flex flex-row items-center justify-center">
						<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'default', 'my-4')} onClick={() => (archivedOpen = true)}>View archived deals</button>
						@if (archivedOpen) {
							<div data-base-ui-portal="" data-slot="dialog-portal">
								<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={() => (archivedOpen = false)}></div>
								<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content('lg:max-w-4xl overflow-y-auto max-h-9/10 top-1/20 translate-y-0')} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (archivedOpen = false)}>
									<h2 data-slot="dialog-title" class={dialog.title}>Archived Deals</h2>
									<div class="flex flex-col gap-8">
										@for (const group of page.board.archived; key group.key) {
											<div class="flex flex-col gap-4">
												<h4 class="font-bold">{group.title}</h4>
												<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-8">
													@for (const deal of group.deals; key deal.id) {
														<div>
															<div class="cursor-pointer" onClick={() => open(deal.id)}>
																<div data-slot="card" data-size="default" class={CARD}>
																	<div data-slot="card-content" class="gap-3 px-3 flex flex-col">
																		<div class="flex-1 flex">
																			<p class="flex-1 text-sm font-medium mb-2">
																				<span hidden={!deal.hasCompany}>{deal.companyName}</span>
																				{deal.line}
																				{deal.title}
																			</p>
																			<span hidden={!deal.hasCompany}>
																				<Avatar src={deal.companyLogo} first={deal.companyInitial} cls="w-[20px] h-[20px]" fallbackCls="text-xs" />
																			</span>
																		</div>
																		<p class="text-xs text-muted-foreground">
																			<span>{deal.amount}</span>
																			{deal.separator}
																			{deal.categories}
																		</p>
																	</div>
																</div>
															</div>
														</div>
													}
												</div>
											</div>
										}
									</div>
									<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={() => (archivedOpen = false)}>
										<XIcon />
										<span class="sr-only">Close</span>
									</button>
								</div>
							</div>
						}
					</div>
				}
			</div>
		</span>
	} @pending {
		<span></span>
	}
}
