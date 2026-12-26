// /contacts: acrm/contacts/ContactList.tsx (desktop). The list follows its address (filter, sort, page, perPage):
// a filter, a sort or a page navigates, and the server renders the rows. Rows can be selected for the bulk tag,
// export and delete actions.
import { readAgain } from '../../lib/again.ts';
import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { InBrowser } from '../../components/in-browser.tsrx';
import { ContactFilters } from '../../components/contact-filters.tsrx';
import { ArrowUpDownIcon } from '../../components/icons/arrow-up-down.tsrx';
import { ChevronDownIcon } from '../../components/icons/chevron-down.tsrx';
import { DownloadIcon } from '../../components/icons/download.tsrx';
import { PlusIcon } from '../../components/icons/plus.tsrx';
import { TagIcon } from '../../components/icons/tag.tsrx';
import { TrashIcon } from '../../components/icons/trash.tsrx';
import { XIcon } from '../../components/icons/x.tsrx';
import { SaveIcon } from '../../components/icons/save.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { Pagination } from '../../components/pagination.tsrx';
import { MobileContactFilterSheet, MobileContactsList } from '../../components/mobile/contacts-list.tsrx';
import { MobileLayout } from '../../components/mobile/layout.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { CONTACT_DEFAULTS } from '../../lib/contacts.ts';
import { getList } from '../../lib/data.ts';
import { deleted } from '../../lib/deleted.ts';
import { exportList, exportTicked } from '../../lib/export.ts';
import { goTo, paramsSearch, readParams, searchNow, toggled } from '../../lib/list-params.ts';
import { avatar, avatarFallback, avatarImage, badge, button, card, checkbox, checkboxIndicator, cn, input, menu } from '../../lib/ui.ts';
import { applyTag, createTag, TAG_COLORS } from '../../lib/tags.ts';
import { hexToRgb } from '../../lib/contacts.ts';
import { keepSelected, restoreSelection } from '../../lib/list-memory.ts';
import { ListEmpty } from '../../components/list-empty.tsrx';
import { focusSoon } from '../../lib/popups.ts';
import { contacts } from '../../server/pages.ts';

const TOGGLE = 'cursor-pointer flex flex-row items-center justify-between gap-2 px-2.5 w-full w-auto md:w-full justify-between h-10 md:h-8';
const toggleClass = (active: boolean, extra = '') => button(active ? 'secondary' : 'ghost', 'sm', cn(TOGGLE, extra));
const HIDDEN_INPUT = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
const SORT_FIELDS = [
	{ field: 'first_name', label: 'First name' },
	{ field: 'last_name', label: 'Last name' },
	{ field: 'last_seen', label: 'Last seen' },
];

function withoutSearch(search: string): string {
	const p = readParams(search, CONTACT_DEFAULTS);
	const { q: _q, ...filter } = p.filter;
	return paramsSearch({ ...p, filter });
}

export default function Contacts({ url }: PageProps) @{
	const page = computed(async () => contacts(url.search));
	let gone = state<number[]>([]);
	const rows = computed(() => page.list.rows.filter((row) => !gone.includes(row.id)));
	let selected = state<number[]>([]);
	let allSelected = state(false);
	/** The row ticked or unticked last. */
	let last = state<number | null>(null);
	let sortOpen = state(false);
	let tagOpen = state(false);
	let tagMode = state<'select' | 'create'>('select');
	let tagName = state('');
	let tagColor = state(TAG_COLORS[0]!);
	let tagBusy = state(false);
	const exportSelected = async () => {
		await exportTicked(selected);
	};
	const closeTag = () => (tagOpen = false);
	/** As new each time it opens, not as it closes: what it shows then would be drawn into a dialog on its way out (LOG M43). */
	const openTag = () => {
		tagMode = 'select';
		tagName = '';
		tagColor = TAG_COLORS[0]!;
		tagOpen = true;
	};
	const tagWith = async (tagId: number) => {
		tagBusy = true;
		try {
			await applyTag(tagId, selected);
			closeTag();
			select([]);
		} finally {
			tagBusy = false;
		}
	};
	const saveTag = async (event: SubmitEvent) => {
		event.preventDefault();
		if (!tagName.trim()) return;
		tagBusy = true;
		try {
			await tagWith(await createTag(tagName.trim(), tagColor));
		} finally {
			tagBusy = false;
		}
	};
	const current = () => readParams(searchNow(), CONTACT_DEFAULTS);
	const setFilter = (value: Record<string, unknown>) => {
		const p = current();
		void goTo('/contacts', { ...p, filter: toggled(value, p.filter), page: 1 });
	};
	const search = (event: Event) => {
		const value = (event.target as HTMLInputElement).value;
		const p = current();
		const filter = { ...p.filter };
		if (value) filter.q = value;
		else delete filter.q;
		void goTo('/contacts', { ...p, filter, page: 1 });
	};
	const sortBy = (field: string) => {
		const p = current();
		sortOpen = false;
		void goTo('/contacts', { ...p, sort: field, order: p.sort === field ? (p.order === 'ASC' ? 'DESC' : 'ASC') : 'ASC', page: 1 });
	};
	const select = (ids: number[]) => {
		if (!ids.length) allSelected = false;
		selected = ids;
		keepSelected(ids);
	};
	const tick = (id: number, range: boolean) => {
		const on = !selected.includes(id);
		// With Shift held, all from the row pressed before to this one (ContactListContent.tsx).
		const shown = rows.map((row) => row.id);
		const [from, to] = [shown.indexOf(last ?? -1), shown.indexOf(id)].sort((a, b) => a - b) as [number, number];
		const ids = range && from >= 0 ? shown.slice(from, to + 1) : [id];
		last = id;
		select(on ? [...new Set([...selected, ...ids])] : selected.filter((s) => !ids.includes(s)));
	};
	/** All that match, on every page of the list; the button then goes. */
	const selectAll = async () => {
		const p = current();
		const all = await getList('contacts', { filter: p.filter, sort: { field: p.sort, order: p.order }, pagination: { page: 1, perPage: page.list.total } });
		select(all.data.map((c) => c.id as number));
		allSelected = true;
	};
	const deleteSelected = () => {
		const ids = [...selected];
		deleted('contacts', ids, { undo: () => {
			gone = gone.filter((id) => !ids.includes(id));
			void readAgain();
		} });
		gone = [...gone, ...ids];
		select([]);
		// What comes after them on the list.
		void readAgain();
	};

	@try {
		@if (page.mobile) {
			<>
				<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={0} contactName="">
					<MobileContactsList rows={rows} hasNext={page.list.hasNext} perPage={page.list.params.perPage} activeCount={page.list.activeCount} activeFilters={page.list.activeFilters} lastSeen={page.list.lastSeen} statuses={page.list.statuses} tags={page.list.tags} withTasks={page.list.withTasks} managers={page.list.managers} admin={page.me.administrator} />
				</MobileLayout>
				<MobileContactFilterSheet lastSeen={page.list.lastSeen} statuses={page.list.statuses} tags={page.list.tags} withTasks={page.list.withTasks} managers={page.list.managers} admin={page.me.administrator} />
			</>
		} @else {
			<Layout path={url.pathname} me={page.me}>
				<div class="flex justify-between items-start flex-wrap gap-2 my-2">
					<h2 class="text-2xl font-bold tracking-tight mb-2"></h2>
					<div class="flex flex-auto justify-end items-end gap-2 whitespace-nowrap">
						<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-haspopup="menu" aria-expanded={sortOpen ? 'true' : 'false'} id="contacts-sort" class={button('outline', 'sm', 'h-9')} onClick={() => {
							sortOpen = !sortOpen;
							if (sortOpen) placePopup('contacts-sort', 'contacts-sort-pos', 'bottom', 'start');
						}}>
							<ArrowUpDownIcon cls="h-4 w-4" />
							<span class="ml-2">{page.list.sortLabel}</span>
							<ChevronDownIcon cls="ml-2 h-4 w-4" />
						</button>
						<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'cursor-pointer')} disabled={page.list.info.total === 0} data-disabled={(page.list.info.total === 0) ? '' : undefined} onClick={() => void exportList('contacts', current())}>
							<DownloadIcon />
							Export
						</button>
						<a class={button('outline')} aria-label="Create contact" href="/contacts/create">
							<PlusIcon />
							Create contact
						</a>
					</div>
				</div>
				<form class="flex flex-row justify-start items-end gap-x-2 gap-y-3 pointer-events-none flex-wrap [&_.form-helper-text]:hidden"></form>
				<div class="my-2">
					@if (page.list.empty) {
						<ListEmpty title="No contacts found" text="It seems your contact list is empty." label="New Contact" href="/contacts/create" gap="gap-3" />
					}
					<div hidden={page.list.empty} class="flex flex-row gap-8">
						<ContactFilters mobile={false} q={page.list.q} lastSeen={page.list.lastSeen} statuses={page.list.statuses} tags={page.list.tags} withTasks={page.list.withTasks} managers={page.list.managers} admin={page.me.administrator} />
						<div class="w-full flex flex-col gap-4">
							<div data-slot="card" data-size="default" class={card('py-0')}>
								<div class="md:divide-y" onSelectionload={(event: Event) => (selected = (event as CustomEvent<number[]>).detail)} attach={restoreSelection}>
									@for (const row of rows; key row.id) {
										<div class="flex flex-row items-center pl-2 pr-4 py-2 hover:bg-muted transition-colors first:rounded-t-xl last:rounded-b-xl">
											<div class="px-4 py-3 flex items-center cursor-pointer" data-row-checkbox="" data-row-id={String(row.id)} onClick={(event: MouseEvent) => tick(row.id, event.shiftKey)}>
												<span data-checked={selected.includes(row.id) ? '' : undefined} data-unchecked={selected.includes(row.id) ? undefined : ''} role="checkbox" tabindex="0" aria-checked={selected.includes(row.id) ? 'true' : 'false'} data-slot="checkbox" class={checkbox('cursor-pointer')}>
													@if (selected.includes(row.id)) {
														<span data-checked="" data-slot="checkbox-indicator" class={checkboxIndicator}>
															<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
														</span>
													}
												</span>
												<input tabindex="-1" aria-hidden="true" type="checkbox" checked={selected.includes(row.id)} style={HIDDEN_INPUT} />
											</div>
											<a class="flex-1 flex flex-row gap-4 items-center" href={`/contacts/${row.id}/show`}>
												<span data-slot="avatar" data-size="default" class={avatar('w-10 h-10')}>
													<img hidden alt="" data-slot="avatar-image" class={avatarImage()} src={row.avatar || undefined} />
													<span data-slot="avatar-fallback" class={avatarFallback(`${row.first ?? ''}${row.last ?? ''}`, 'text-sm')}>{row.first ?? ''}{row.last ?? ''}</span>
												</span>
												<div class="flex-1 min-w-0">
													<div class="font-medium">{row.name}</div>
													<div hidden={!row.hasSubtitle} class="text-sm text-muted-foreground">
														{row.position}
														<span hidden={!row.company}>{row.company}</span>
														{row.tasks}
														{'\u00a0\u00a0'}
														<div class="inline-block">
															<span>
																<div class="flex gap-2">
																	@for (const tag of row.tags; key tag.id) {
																		<span data-slot="badge" data-variant="outline" class={badge('outline', 'text-black font-normal')} style={tag.style}>{tag.name}</span>
																	}
																</div>
															</span>
														</div>
													</div>
												</div>
												<div hidden={!row.lastSeen} class="text-right ml-4">
													<div class="text-sm text-muted-foreground" title={row.lastSeen ?? ''}>
														{row.lastActivity}{' '}
														<div hidden={!row.status} class="group relative inline-block mr-2">
															<span class="inline-block w-2.5 h-2.5 rounded-full" style={`background-color: ${row.status?.color ?? ''};`}></span>
															<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{row.status?.label ?? ''}</div>
														</div>
													</div>
												</div>
											</a>
										</div>
									}
									@if (!rows.length) {
										<div class="p-4">
											<div class="text-muted-foreground">No contacts found</div>
										</div>
									}
								</div>
							</div>
						</div>
					</div>
				</div>
				@if (selected.length) {
					<div data-slot="card" data-size="default" class={card('flex flex-col gap-2 md:gap-6 md:flex-row items-stretch sm:items-center p-2 px-4 w-[90%] sm:w-fit mx-auto fixed bottom-2 left-0 right-0 z-10 bg-zinc-100 dark:bg-zinc-900')}>
						<div class="flex items-center gap-2">
							<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'default', 'has-[>svg]:px-0')} onClick={() => {
								select([]);
							}}>
								<XIcon />
							</button>
							<span class="text-sm text-muted-foreground">{selected.length === 1 ? '1 item selected' : `${selected.length} items selected`}</span>
						</div>
						<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', 'h-9')} hidden={allSelected} onClick={selectAll}>Select all</button>
						<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', 'h-9')} onClick={openTag}>
							<TagIcon />
							Tag
						</button>
						<button type="button" tabindex="0" data-slot="button" role="button" aria-label="Export" class={button('outline', 'sm', 'flex items-center gap-2 cursor-pointer h-9')} onClick={exportSelected}>
							<DownloadIcon cls="h-4 w-4" />
							Export
						</button>
						<button type="button" tabindex="0" data-slot="button" aria-label="Delete" class={button('destructive', 'default', 'h-9')} onClick={deleteSelected}>
							<TrashIcon />
							Delete
						</button>
					</div>
				}
				<div onPagechange={(event: Event) => void goTo('/contacts', { ...current(), page: Number((event as CustomEvent).detail) })} onPerpagechange={(event: Event) => void goTo('/contacts', { ...current(), perPage: Number((event as CustomEvent).detail), page: 1 })}>
					<Pagination info={page.list.info} />
				</div>
				@if (tagOpen) {
					<div data-base-ui-portal="" data-slot="dialog-portal">
						<div role="presentation" data-base-ui-inert="" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
						<div data-open="" role="presentation" data-slot="dialog-overlay" class="fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" aria-hidden="true" data-base-ui-inert="" style="user-select: none;" onClick={closeTag}></div>
						<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class="fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-6 rounded-xl bg-popover p-6 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 sm:max-w-lg" aria-labelledby="bulk-tag-title" aria-describedby="bulk-tag-description" style="--nested-dialogs: 0;" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && closeTag()}>
							<div data-slot="dialog-header" class="flex flex-col gap-2">
								<h2 id="bulk-tag-title" data-slot="dialog-title" class="leading-none font-medium">{tagMode === 'select' ? 'Add tag to contacts' : 'Create a new tag'}</h2>
								<p id="bulk-tag-description" data-slot="dialog-description" class="text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground">{tagMode === 'select' ? 'Choose an existing tag or create a new one for the selected contacts.' : 'Create a new tag and apply it to the selected contacts.'}</p>
							</div>
							@if (tagMode === 'select') {
								<div class="flex flex-col space-y-2 items-start">
									@for (const f of page.list.tags; key f.key) {
										<button type="button" tabindex="0" data-slot="button" disabled={tagBusy} data-disabled={tagBusy ? '' : undefined} class={button('ghost', 'default', 'px-0 py-0 hover:bg-default dark:hover:bg-default mb-0')} onClick={() => tagWith(Number(f.key))}>
											<span data-slot="badge" data-variant="secondary" class={badge('secondary', 'font-normal text-black cursor-pointer hover:opacity-80 transition-opacity')} style={f.tagStyle}>{f.label}</span>
										</button>
									}
								</div>
							}
							@if (tagMode === 'select') {
								<div class="flex justify-start">
									<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'cursor-pointer')} onClick={() => {
										tagMode = 'create';
										focusSoon('#tag-name');
									}}>
										<PlusIcon />
										Create new tag
									</button>
								</div>
							}
							@if (tagMode === 'create') {
								<form onSubmit={saveTag}>
									<div class="space-y-4 py-4">
										<div class="space-y-2">
											<label data-slot="label" class="flex items-center gap-2 text-sm leading-none font-medium text-muted-foreground select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50" for="tag-name">Tag name</label>
											<input id="tag-name" data-slot="input" placeholder="Enter tag name" class={input()} value={tagName} onInput={(event: InputEvent) => (tagName = (event.target as HTMLInputElement).value)} />
										</div>
										<div class="space-y-2">
											<label data-slot="label" class="flex items-center gap-2 text-sm leading-none font-medium text-muted-foreground select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50">Color</label>
											<div class="flex flex-wrap">
												@for (const color of TAG_COLORS; key color) {
													<button type="button" class={`w-8 h-8 rounded-full inline-block m-1 transition-all ${tagColor === color ? 'ring-2 ring-gray-500 ring-offset-1' : ''}`} style={`background-color: ${hexToRgb(color)};`} onClick={() => (tagColor = color)}></button>
												}
											</div>
										</div>
									</div>
									<div class="flex justify-end gap-2 pt-4">
										<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'default', 'cursor-pointer')} onClick={() => {
											tagMode = 'select';
											document.querySelector<HTMLElement>('[role="dialog"][data-slot="dialog-content"]')?.focus();
										}}>Back to tags</button>
										<button type="submit" tabindex="0" disabled={!tagName.trim() || tagBusy} data-disabled={(!tagName.trim() || tagBusy) ? '' : undefined} data-slot="button" class={button('outline', 'default', 'text-primary cursor-pointer')}>
											<SaveIcon />
											Save
										</button>
									</div>
								</form>
							}
							<button type="button" tabindex="0" data-slot="dialog-close" data-autofocus="" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={closeTag}>
								<XIcon />
								<span class="sr-only">Close</span>
							</button>
						</div>
					</div>
				}
				@if (sortOpen) {
					<div data-base-ui-portal="">
						<InBrowser />
						<div role="presentation" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (sortOpen = false)}></div>
						<div role="presentation" class="isolate z-50 outline-none" id="contacts-sort-pos">
							<div data-side="bottom" data-align="start" data-open="" tabindex="-1" role="menu" aria-labelledby="contacts-sort" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (sortOpen = false)}>
								@for (const s of SORT_FIELDS; key s.field) {
									<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} onClick={() => sortBy(s.field)}>
										{s.label}{' '}
										{page.list?.params.sort === s.field && page.list?.params.order === 'ASC' ? 'descending' : 'ascending'}
									</div>
								}
							</div>
						</div>
					</div>
				}
			</Layout>
		}
	} @pending {
		<div id="root"></div>
	}
}

