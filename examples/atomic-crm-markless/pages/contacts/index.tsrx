// /contacts: acrm/contacts/ContactList.tsx (desktop). The list follows its address (filter, sort, page, perPage):
// a filter, a sort or a page navigates, and the server renders the rows. Rows can be selected for the bulk tag,
// export and delete actions.
import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Avatar } from '../../components/avatar.tsrx';
import { ArrowUpDownIcon, SquareCheckBigIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CircleXIcon, ClockIcon, DownloadIcon, EllipsisIcon, PlusIcon, SearchIcon, TagIcon, TrashIcon, TrendingUpIcon, UploadIcon, UsersIcon, XIcon, SaveIcon } from '../../components/icons.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { contactsPage, CONTACT_DEFAULTS } from '../../lib/contacts.ts';
import { identity, removeMany } from '../../lib/data.ts';
import { goTo, readParams, toggled } from '../../lib/list-params.ts';
import { notify } from '../../lib/notify.ts';
import { badge, button, card, checkbox, checkboxIndicator, cn, input, menu } from '../../lib/ui.ts';
import { refresh } from '../../lib/refresh.ts';
import { applyTag, createTag, TAG_COLORS } from '../../lib/tags.ts';
import { hexToRgb } from '../../lib/contacts.ts';

const TOGGLE = 'cursor-pointer flex flex-row items-center justify-between gap-2 px-2.5 w-full w-auto md:w-full justify-between h-10 md:h-8';
const HIDDEN_INPUT = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
const toggleClass = (active: boolean, extra = '') => button(active ? 'secondary' : 'ghost', 'sm', cn(TOGGLE, extra));
const PAGE_LINK = (active: boolean) => button(active ? 'outline' : 'ghost', 'icon');
const SORT_FIELDS = [
	{ field: 'first_name', label: 'First name' },
	{ field: 'last_name', label: 'Last name' },
	{ field: 'last_seen', label: 'Last seen' },
];

export default function Contacts({ url }: PageProps) @{
	const page = computed(async () => {
		const me = (await identity())!;
		return { me, list: await contactsPage(url.search, me.id) };
	});
	let selected = state<number[]>([]);
	let sortOpen = state(false);
	let perPageOpen = state(false);
	let tagOpen = state(false);
	let tagMode = state<'select' | 'create'>('select');
	let tagName = state('');
	let tagColor = state(TAG_COLORS[0]!);
	let tagBusy = state(false);
	const closeTag = () => {
		tagOpen = false;
		tagMode = 'select';
		tagName = '';
		tagColor = TAG_COLORS[0]!;
	};
	const tagWith = async (tagId: number) => {
		tagBusy = true;
		try {
			await applyTag(tagId, selected);
			closeTag();
			selected = [];
			await refresh();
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
	const current = () => readParams(url.search, CONTACT_DEFAULTS);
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
	const toPage = (n: number) => void goTo('/contacts', { ...current(), page: n });
	const setPerPage = (n: number) => {
		perPageOpen = false;
		void goTo('/contacts', { ...current(), perPage: n, page: 1 });
	};
	const toggle = (id: number) => (selected = selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id]);
	const deleteSelected = () => {
		const ids = selected;
		selected = [];
		notify('ra.notification.deleted', { messageArgs: { smart_count: ids.length }, undoable: true, commit: async () => {
			await removeMany('contacts', ids);
			await refresh();
		} });
	};

	@try {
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
					<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'flex items-center gap-2 cursor-pointer')}>
						<UploadIcon />
						Import CSV
					</button>
					<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'cursor-pointer')}>
						<DownloadIcon />
						Export
					</button>
					<a class={button('default', 'default')} aria-label="Create contact" href="/contacts/create">
						<PlusIcon />
						Create contact
					</a>
				</div>
			</div>
			<div class="my-2">
				<div class="flex flex-row gap-8">
					<div class="w-52 min-w-52 order-first pt-0.75 flex flex-col gap-4">
						<form onSubmit={(event: SubmitEvent) => event.preventDefault()}>
							<div class="flex flex-grow relative mt-auto">
								<div data-slot="form-item" class="grid gap-2 flex-grow" role="group">
									<input id="contacts-q" data-slot="form-control" placeholder="Search name, company..." aria-describedby="contacts-q-description" aria-invalid="false" class={input()} value={page.list.q} name="q" onChange={search} />
								</div>
								<SearchIcon cls="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4" />
							</div>
						</form>
						<div class="flex flex-col gap-2">
							<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><ClockIcon />Last seen</h3>
							<div class="flex md:flex-col flex-wrap items-start pl-4">
								@for (const f of page.list.lastSeen; key f.key) {
									<button type="button" tabindex="0" data-slot="button" class={toggleClass(f.active)} onClick={() => setFilter(f.value)}>
										{f.label}
										<svg hidden={!f.active} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
									</button>
								}
							</div>
						</div>
						<div class="flex flex-col gap-2">
							<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><TrendingUpIcon />Status</h3>
							<div class="flex md:flex-col flex-wrap items-start pl-4">
								@for (const f of page.list.statuses; key f.key) {
									<button type="button" tabindex="0" data-slot="button" class={toggleClass(f.active)} onClick={() => setFilter(f.value)}>
										<span>
											{f.label}{' '}
											<div class="group relative inline-block mr-2">
												<span class="inline-block w-2.5 h-2.5 rounded-full" style={`background-color: ${f.color};`}></span>
												<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{f.label}</div>
											</div>
										</span>
										<svg hidden={!f.active} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
									</button>
								}
							</div>
						</div>
						<div class="flex flex-col gap-2">
							<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><TagIcon />Tags</h3>
							<div class="flex md:flex-col flex-wrap items-start pl-4">
								@for (const f of page.list.tags; key f.key) {
									<button type="button" tabindex="0" data-slot="button" class={toggleClass(f.active)} onClick={() => setFilter(f.value)}>
										<span data-slot="badge" data-variant="secondary" class={badge('secondary', 'text-black text-sm md:text-xs font-normal cursor-pointer')} style={f.tagStyle}>{f.label}</span>
										<svg hidden={!f.active} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
									</button>
								}
							</div>
						</div>
						<div class="flex flex-col gap-2">
							<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><SquareCheckBigIcon />Tasks</h3>
							<div class="flex md:flex-col flex-wrap items-start pl-4">
								<button type="button" tabindex="0" data-slot="button" class={button(page.list.withTasks ? 'secondary' : 'ghost', 'sm', 'cursor-pointer flex flex-row items-center justify-between gap-2 px-2.5 w-full h-10 md:h-8')} onClick={() => setFilter({ 'nb_tasks@gt': 0 })}>
									With pending tasks
									<svg hidden={!page.list.withTasks} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
								</button>
							</div>
						</div>
						<div class="flex flex-col gap-2">
							<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><UsersIcon />Account manager</h3>
							<div class="flex md:flex-col flex-wrap items-start pl-4">
								@for (const f of page.list.managers; key f.key) {
									<button hidden={f.key !== 'me' && !page.me.administrator} type="button" tabindex="0" data-slot="button" class={toggleClass(f.active, 'max-w-full')} onClick={() => setFilter(f.value)}>
										<span class="min-w-0 truncate">{f.label}</span>
										<svg hidden={!f.active} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
									</button>
								}
							</div>
						</div>
					</div>
					<div class="w-full flex flex-col gap-4">
						<div data-slot="card" data-size="default" class={card('py-0')}>
							<div class="md:divide-y">
								@for (const row of page.list.rows; key row.id) {
									<div class="flex flex-row items-center pl-2 pr-4 py-2 hover:bg-muted transition-colors first:rounded-t-xl last:rounded-b-xl">
										<div class="px-4 py-3 flex items-center cursor-pointer" onClick={() => toggle(row.id)}>
											<span data-checked={selected.includes(row.id) ? '' : undefined} data-unchecked={selected.includes(row.id) ? undefined : ''} role="checkbox" tabindex="0" aria-checked={selected.includes(row.id) ? 'true' : 'false'} data-slot="checkbox" class={checkbox('cursor-pointer')}>
												<span data-checked="" data-slot="checkbox-indicator" class={checkboxIndicator} hidden={!selected.includes(row.id)}>
													<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
												</span>
											</span>
											<input tabindex="-1" aria-hidden="true" type="checkbox" style={HIDDEN_INPUT} />
										</div>
										<a class="flex-1 flex flex-row gap-4 items-center" href={`/contacts/${row.id}/show`}>
											<Avatar src={row.avatar} first={row.first} second={row.last} cls="w-10 h-10" fallbackCls="text-sm" />
											<div class="flex-1 min-w-0">
												<div class="font-medium">{row.name}</div>
												<div class="text-sm text-muted-foreground" hidden={!row.hasSubtitle}>
													{row.position}
													<span hidden={!row.company}>{row.company}</span>
													{row.tasks}
													{'\u00a0\u00a0'}
													<div class="inline-block">
														<span>
															<div class="flex gap-2">
																@for (const tag of row.tags; key tag.id) {
																	<span data-slot="badge" data-variant="outline" class={badge('outline', 'text-black font-normal')} source="name" style={tag.style}>{tag.name}</span>
																}
															</div>
														</span>
													</div>
												</div>
											</div>
											<div class="text-right ml-4" hidden={!row.lastSeen}>
												<div class="text-sm text-muted-foreground" title={row.lastSeen ?? ''}>
													{row.lastActivity}{' '}
													<div class="group relative inline-block mr-2" hidden={!row.status}>
														<span class="inline-block w-2.5 h-2.5 rounded-full" style={`background-color: ${row.status?.color ?? ''};`}></span>
														<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{row.status?.label ?? ''}</div>
													</div>
												</div>
											</div>
										</a>
									</div>
								}
							</div>
						</div>
						<div class="flex items-center justify-end space-x-2 gap-4 undefined">
							<div class="hidden md:flex items-center space-x-2">
								<p class="text-sm font-medium">Rows per page:</p>
								<button type="button" tabindex="0" id="contacts-per-page" role="combobox" aria-expanded={perPageOpen ? 'true' : 'false'} aria-haspopup="listbox" data-slot="select-trigger" data-size="default" class="flex items-center justify-between gap-1.5 rounded-md border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 h-8 w-fit" onClick={() => {
									perPageOpen = !perPageOpen;
									if (perPageOpen) placePopup('contacts-per-page', 'contacts-per-page-pos', 'top', 'start');
								}}>
									<span data-slot="select-value" class="flex flex-1 text-left">{String(page.list.params.perPage)}</span>
									<ChevronDownIcon cls="pointer-events-none size-4 text-muted-foreground" />
								</button>
							</div>
							<div class="text-sm text-muted-foreground">{page.list.range}</div>
							<nav role="navigation" aria-label="pagination" data-slot="pagination" class="flex justify-center -w-full -mx-auto">
								<ul data-slot="pagination-content" class="flex items-center gap-1">
									<li data-slot="pagination-item">
										<span hidden={page.list.hasPrev} class="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium size-9">
											<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-left text-muted-foreground" aria-label="Go to previous page"><path d="m15 18-6-6 6-6" /></svg>
										</span>
										<a hidden={!page.list.hasPrev} data-slot="pagination-link" aria-label="Go to previous page" href="#" class={button('ghost', 'icon')} onClick={(event: MouseEvent) => {
											event.preventDefault();
											toPage(page.list.params.page - 1);
										}}>
											<ChevronLeftIcon />
										</a>
									</li>
									@for (const p of page.list.pages; key p.key) {
										<li data-slot="pagination-item">
											<a hidden={p.kind !== 'page'} aria-current={p.active ? 'page' : undefined} data-slot="pagination-link" data-active={p.active ? 'true' : 'false'} class={PAGE_LINK(p.active)} href="#" onClick={(event: MouseEvent) => {
												event.preventDefault();
												toPage(p.n);
											}}>{String(p.n)}</a>
											<span hidden={p.kind !== 'ellipsis'} aria-hidden="true" data-slot="pagination-ellipsis" class="flex size-9 items-center justify-center [&_svg:not([class*='size-'])]:size-4">
												<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-ellipsis" aria-hidden="true"><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" /></svg>
												<span class="sr-only">More pages</span>
											</span>
										</li>
									}
									<li data-slot="pagination-item">
										<a hidden={!page.list.hasNext} data-slot="pagination-link" aria-label="Go to next page" href="#" class={button('ghost', 'default', 'gap-1 px-2.5 sm:pr-2.5')} onClick={(event: MouseEvent) => {
											event.preventDefault();
											toPage(page.list.params.page + 1);
										}}>
											<ChevronRightIcon />
										</a>
										<span hidden={page.list.hasNext} class="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium size-9">
											<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-right text-muted-foreground" aria-label="Go to next page"><path d="m9 18 6-6-6-6" /></svg>
										</span>
									</li>
								</ul>
							</nav>
						</div>
					</div>
				</div>
			</div>
			<div hidden={!selected.length} data-slot="card" data-size="default" class={card('flex flex-col gap-2 md:gap-6 md:flex-row items-stretch sm:items-center p-2 px-4 w-[90%] sm:w-fit mx-auto fixed bottom-2 left-0 right-0 z-10 bg-zinc-100 dark:bg-zinc-900')}>
				<div class="flex items-center gap-2">
					<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'icon-sm')} onClick={() => (selected = [])}>
						<XIcon />
					</button>
					<span class="text-sm text-muted-foreground">{selected.length === 1 ? '1 item selected' : `${selected.length} items selected`}</span>
				</div>
				<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', 'h-9')} onClick={() => (selected = [...new Set([...selected, ...page.list.rows.map((r) => r.id)])])}>Select all</button>
				<button type="button" tabindex="0" data-slot="button" class={button('outline', 'sm', 'h-9')} onClick={() => (tagOpen = true)}>
					<TagIcon />
					Tag
				</button>
				<button type="button" tabindex="0" data-slot="button" role="button" aria-label="Export" class={button('outline', 'sm', 'h-9 cursor-pointer')}>
					<DownloadIcon cls="h-4 w-4" />
					Export
				</button>
				<button type="button" tabindex="0" data-slot="button" aria-label="Delete" class={button('destructive', 'sm', 'h-9')} onClick={deleteSelected}>
					<TrashIcon />
					Delete
				</button>
			</div>
			<div data-base-ui-portal="" data-slot="dialog-portal" hidden={!tagOpen}>
				<div role="presentation" data-base-ui-inert="" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
				<div data-open="" role="presentation" data-slot="dialog-overlay" class="fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" aria-hidden="true" data-base-ui-inert="" style="user-select: none;" onClick={closeTag}></div>
				<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class="fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-6 rounded-xl bg-popover p-6 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 sm:max-w-lg" aria-labelledby="bulk-tag-title" aria-describedby="bulk-tag-description" style="--nested-dialogs: 0;" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && closeTag()}>
					<div data-slot="dialog-header" class="flex flex-col gap-2">
						<h2 id="bulk-tag-title" data-slot="dialog-title" class="leading-none font-medium">{tagMode === 'select' ? 'Add tag to contacts' : 'Create a new tag'}</h2>
						<p id="bulk-tag-description" data-slot="dialog-description" class="text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground">{tagMode === 'select' ? 'Choose an existing tag or create a new one for the selected contacts.' : 'Create a new tag and apply it to the selected contacts.'}</p>
					</div>
					<div class="flex flex-col space-y-2 items-start" hidden={tagMode !== 'select'}>
						@for (const f of page.list.tags; key f.key) {
							<button type="button" tabindex="0" data-slot="button" disabled={tagBusy} class={button('ghost', 'default', 'px-0 py-0 hover:bg-default dark:hover:bg-default mb-0')} onClick={() => tagWith(Number(f.key))}>
								<span data-slot="badge" data-variant="secondary" class={badge('secondary', 'font-normal text-black cursor-pointer hover:opacity-80 transition-opacity')} style={f.tagStyle}>{f.label}</span>
							</button>
						}
					</div>
					<div class="flex justify-start" hidden={tagMode !== 'select'}>
						<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'cursor-pointer')} onClick={() => (tagMode = 'create')}>
							<PlusIcon />
							Create new tag
						</button>
					</div>
					<form hidden={tagMode !== 'create'} onSubmit={saveTag}>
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
							<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'default', 'cursor-pointer')} onClick={() => (tagMode = 'select')}>Back to tags</button>
							<button type="submit" tabindex="0" disabled={!tagName.trim() || tagBusy} data-slot="button" class={button('outline', 'default', 'text-primary cursor-pointer')}>
								<SaveIcon />
								Save
							</button>
						</div>
					</form>
					<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={closeTag}>
						<XIcon />
						<span class="sr-only">Close</span>
					</button>
				</div>
			</div>
			<div data-base-ui-portal="" hidden={!sortOpen}>
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (sortOpen = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="contacts-sort-pos">
					<div tabindex="-1" role="menu" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (sortOpen = false)}>
						@for (const s of SORT_FIELDS; key s.field) {
							<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item()} onClick={() => sortBy(s.field)}>
								{s.label}{' '}
								{page.list.params.sort === s.field ? (page.list.params.order === 'ASC' ? 'descending' : 'ascending') : 'ascending'}
							</div>
						}
					</div>
				</div>
			</div>
			<div data-base-ui-portal="" hidden={!perPageOpen}>
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (perPageOpen = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="contacts-per-page-pos">
					<div tabindex="-1" role="listbox" data-slot="select-content" class="relative isolate z-50 max-h-(--available-height) w-(--anchor-width) min-w-36 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-md bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10 duration-100 p-1">
						@for (const n of [5, 10, 25, 50]; key n) {
							<div role="option" tabindex="-1" aria-selected={page.list.params.perPage === n ? 'true' : 'false'} data-slot="select-item" class="relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-sm outline-hidden select-none hover:bg-accent" onClick={() => setPerPage(n)}>
								<span class="flex flex-1 shrink-0 gap-2 whitespace-nowrap">{String(n)}</span>
							</div>
						}
					</div>
				</div>
			</div>
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}

