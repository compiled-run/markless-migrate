// /contacts on mobile: acrm/contacts/ContactList.tsx, ContactListMobile: the header ("Contacts", the "Add filter"
// sheet of misc/ResponsiveFilters.tsx), the active filters (ContactListFilterSummary, each removing itself), the rows
// (ContactListContentMobile) and more rows as the end of the list comes into view (InfinitePagination: the address's
// perPage grows by 25, and the server renders the longer list). A filter navigates and the sheet stays open
// (lib/behaviors.ts `reopenFilterSheet`); Confirm closes it.
import { state } from '@markless/core';
import { Avatar } from '../avatar.tsrx';
import { InfinitePagination } from '../infinite-pagination.tsrx';
import { ContactFilters } from '../contact-filters.tsrx';
import { CircleXIcon } from '../icons/circle-x.tsrx';
import { FunnelIcon } from '../icons/funnel.tsrx';
import { PlusIcon } from '../icons/plus.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { MobileHeader } from './header.tsrx';
import { markFilterSheet, reopenFilterSheet } from '../../lib/behaviors.ts';
import { CONTACT_DEFAULTS, type ContactRow, type FilterButton } from '../../lib/contacts.ts';
import { goTo, readParams, searchNow, toggled } from '../../lib/list-params.ts';
import { badge, button, cn, sheet } from '../../lib/ui.ts';

const GUARD = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
const ACTIVE = button('secondary', 'sm', 'cursor-pointer flex flex-row items-center justify-between gap-2 px-2 w-full h-8 w-auto justify-between h-8');
const BADGE = 'absolute -top-1 -right-1 h-5 w-5 p-0 text-xs flex items-center justify-center';

export function MobileContactsList({ rows, hasNext, perPage, activeCount, activeFilters, lastSeen, statuses, tags, withTasks, managers, admin }: { rows: ContactRow[]; hasNext: boolean; perPage: number; activeCount: number; activeFilters: { key: string; value: Record<string, unknown>; text: string; status: string; statusStyle: string; tag: string; tagStyle: string }[]; lastSeen: FilterButton[]; statuses: FilterButton[]; tags: FilterButton[]; withTasks: boolean; managers: FilterButton[]; admin: boolean }) @{
	const openSheet = () => document.querySelector('[data-filter-sheet]')?.dispatchEvent(new CustomEvent('opensheet'));
	const remove = (value: Record<string, unknown>) => {
		const p = readParams(searchNow(), CONTACT_DEFAULTS);
		void goTo('/contacts', { ...p, filter: toggled(value, p.filter), page: 1 });
	};
	const growList = () => {
		const p = readParams(location.search, CONTACT_DEFAULTS);
		void goTo('/contacts', { ...p, perPage: p.perPage + 25, page: 1 });
	};

	<div>
		@if (!rows.length && !activeCount) {
			<div class="flex flex-col justify-center items-center gap-3" style="height: calc(100dvh - 64px);">
				<img src="/img/empty.svg" alt="No contacts found" />
				<div class="flex flex-col gap-0 items-center">
					<h6 class="text-lg font-bold">No contacts found</h6>
					<p class="text-sm text-muted-foreground text-center mb-4">It seems your contact list is empty.</p>
				</div>
				<div class="flex flex-row gap-2">
					<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'gap-2')} onClick={() => document.querySelector('[data-contact-sheet]')?.dispatchEvent(new CustomEvent('opencontactsheet', { detail: null }))}>
						<PlusIcon cls="h-4 w-4" />
						New Contact
					</button>
				</div>
			</div>
		}
		<div hidden={!rows.length && !activeCount}>
		<MobileHeader>
			<div class="flex flex-1 items-center justify-between">
				<h1 class="text-xl font-semibold">Contacts</h1>
				<div class="flex">
					<button type="button" tabindex="0" data-slot="sheet-trigger" aria-label="Add filter" aria-haspopup="dialog" aria-expanded="false" class={button('ghost', 'icon', 'relative size-9')} onClick={openSheet}>
						<FunnelIcon cls="size-5" />
						@if (activeCount) {
							<span data-slot="badge" data-variant="destructive" class={badge('destructive', BADGE)}>{activeCount}</span>
						}
					</button>
				</div>
			</div>
		</MobileHeader>
		<main class="max-w-screen-xl mx-auto pt-18 px-4 pb-24 min-h-screen overflow-y-auto" id="main-content">
			<div hidden={!activeCount} class="flex flex-wrap items-start mb-4 gap-1">
				@for (const f of activeFilters; key f.key) {
					<button type="button" tabindex="0" data-slot="button" class={ACTIVE} onClick={() => remove(f.value)}>
						{f.text}
						<span hidden={!f.status}>
							{f.status}{' '}
							<div class="group relative inline-block mr-2">
								<span class="inline-block w-2.5 h-2.5 rounded-full" style={f.statusStyle}></span>
								<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{f.status}</div>
							</div>
						</span>
						<span hidden={!f.tag} data-slot="badge" data-variant="secondary" class={badge('secondary', 'text-black text-sm md:text-xs font-normal cursor-pointer')} style={f.tagStyle}>{f.tag}</span>
						<CircleXIcon cls="opacity-50" />
					</button>
				}
			</div>
			<div class="md:divide-y">
				@for (const row of rows; key row.id) {
					<a class="flex flex-row gap-4 items-center py-2 hover:bg-muted transition-colors" href={`/contacts/${row.id}/show`}>
						<Avatar src={row.avatar} first={row.first} second={row.last} cls="w-10 h-10" fallbackCls="text-sm" />
						<div class="flex flex-col grow justify-between">
							<div class="flex-1 min-w-0">
								<div class="flex justify-between">
									<div class="font-medium">{row.name}</div>
									@if (row.status) {
										<div class="group relative inline-block mr-2">
											<span class="inline-block w-2.5 h-2.5 rounded-full" style={`background-color: ${row.status?.color ?? ''};`}></span>
											<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{row.status?.label ?? ''}</div>
										</div>
									}
								</div>
								<div class="text-sm text-muted-foreground">
									<div class="flex flex-col gap-1">
										<span>
											{row.position}
											@if (row.company) {
												<span>{row.company}</span>
											}
										</span>
										@if (row.taskCount) {
											<span>{row.taskCount}</span>
										}
									</div>
								</div>
							</div>
						</div>
					</a>
				}
				@if (rows.length <= 0) {
					<div class="p-4">
						<div class="text-muted-foreground">No contacts found</div>
					</div>
				}
			</div>
			<div class="flex justify-center" onLoadmore={growList}>
				<InfinitePagination more={hasNext} />
			</div>
		</main>
		</div>
	</div>
}

/** The "Add filter" sheet (misc/ResponsiveFilters.tsx), after the page's root as the original's portal; opened by
 * `opensheet` from the list's header button. */
export function MobileContactFilterSheet({ lastSeen, statuses, tags, withTasks, managers, admin }: { lastSeen: FilterButton[]; statuses: FilterButton[]; tags: FilterButton[]; withTasks: boolean; managers: FilterButton[]; admin: boolean }) @{
	let open = state(false);
	let again = state(false);
	const setOpen = (value: boolean) => {
		open = value;
		markFilterSheet(value);
	};
	const clear = () => {
		const p = readParams(searchNow(), CONTACT_DEFAULTS);
		setOpen(false);
		// The original's setFilters({}, []): an empty list of shown filters stands in the address.
		void goTo('/contacts', { ...p, displayedFilters: [] as never, filter: {}, page: 1 });
	};

	<span style="display: contents;" data-filter-sheet="" attach={reopenFilterSheet} onReopensheet={() => {
		again = true;
		setOpen(true);
	}} onOpensheet={() => setOpen(true)}>
		@if (open) {
			<div data-base-ui-portal="" data-slot="sheet-portal" data-reopened={again ? '' : undefined}>
				<div role="presentation" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
				<div data-open="" role="presentation" data-slot="sheet-overlay" class={sheet.backdrop} aria-hidden="true" onClick={() => setOpen(false)}></div>
				<span data-type="inside" aria-hidden="true" tabindex="0" style={GUARD}></span>
				<div data-open="" role="dialog" tabindex="-1" data-slot="sheet-content" data-side="bottom" class={sheet.content('data-[side=bottom]:h-dvh p-4 flex flex-col')} aria-labelledby="filter-sheet-title" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)}>
					<div data-slot="sheet-header" class={cn(sheet.header, '-p-4')}>
							<h2 id="filter-sheet-title" data-slot="sheet-title" class="font-medium text-foreground text-xl">Add filter</h2>
						</div>
					<ContactFilters mobile={true} q="" lastSeen={lastSeen} statuses={statuses} tags={tags} withTasks={withTasks} managers={managers} admin={admin} />
					<div data-slot="sheet-footer" class={cn(sheet.footer, '-p-4 relative')}>
						<div class="absolute -top-12 left-0 right-0 h-8 bg-gradient-to-t from-background to-transparent pointer-events-none"></div>
						<div class="flex w-full gap-4">
							<button type="button" tabindex="0" data-slot="sheet-close" class={button('secondary', 'default', 'flex-1')} onClick={clear}>Clear filters</button>
							<button type="button" tabindex="0" data-slot="sheet-close" class={button('default', 'default', 'flex-1')} onClick={() => setOpen(false)}>Confirm</button>
						</div>
					</div>
					<button type="button" tabindex="0" data-slot="sheet-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={() => setOpen(false)}>
						<XIcon cls="size-6 md:size-4" />
						<span class="sr-only">Close</span>
					</button>
				</div>
			</div>
		}
	</span>
}
