// /companies: acrm/companies/CompanyList.tsx (desktop): sort, import, export and "New Company"; the filters
// (CompanyListFilter.tsx: name search, size, sector, account manager); the cards (GridList.tsx, CompanyCard.tsx:
// logo, name, sector, up to three contacts' avatars and "+n", deals); the pagination (10, 25, 50, 100 a page).
// The list follows its address: a filter, a sort or a page navigates, and the server renders the cards.
import { computed, state } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Avatar } from '../../components/avatar.tsrx';
import { ArrowUpDownIcon, BuildingIcon, CircleXIcon, ChevronDownIcon, DownloadIcon, HandshakeIcon, PlusIcon, SearchIcon, TruckIcon, UploadIcon, UsersIcon } from '../../components/icons.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { Pagination } from '../../components/pagination.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { companiesPage, COMPANY_DEFAULTS } from '../../lib/companies.ts';
import { identity } from '../../lib/data.ts';
import { goTo, readParams, toggled } from '../../lib/list-params.ts';
import { button, card, cn, input, menu } from '../../lib/ui.ts';

const TOGGLE = 'cursor-pointer flex flex-row items-center gap-2 px-2.5 w-full justify-between';
const toggleClass = (active: boolean) => button(active ? 'secondary' : 'ghost', 'sm', TOGGLE);
const CARD = card('h-[200px] flex flex-col justify-between p-4 hover:bg-muted');
const GRID = 'grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));';
const GROUP = '*:data-[slot=avatar]:ring-background flex -space-x-0.5 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:grayscale-50';
const SORT_FIELDS = [
	{ field: 'name', label: 'Company name' },
	{ field: 'created_at', label: 'Created at' },
	{ field: 'nb_contacts', label: 'Number of contacts' },
];
const PER_PAGE = [10, 25, 50, 100];

export default function Companies({ url }: PageProps) @{
	const page = computed(async () => {
		const me = (await identity())!;
		return { me, list: await companiesPage(url.search, me.id) };
	});
	let sortOpen = state(false);
	const current = () => readParams(location.search, COMPANY_DEFAULTS);
	const setFilter = (value: Record<string, unknown>) => {
		const p = current();
		void goTo('/companies', { ...p, filter: toggled(value, p.filter), page: 1 });
	};
	const search = (event: Event) => {
		const value = (event.target as HTMLInputElement).value;
		const p = current();
		const filter = { ...p.filter };
		if (value) filter.q = value;
		else delete filter.q;
		void goTo('/companies', { ...p, filter, page: 1 });
	};
	const sortBy = (field: string) => {
		const p = current();
		sortOpen = false;
		void goTo('/companies', { ...p, sort: field, order: p.sort === field ? (p.order === 'ASC' ? 'DESC' : 'ASC') : 'ASC', page: 1 });
	};

	@try {
		<Layout path={url.pathname} me={page.me}>
			<div class="flex justify-between items-start flex-wrap gap-2 my-2">
				<h2 class="text-2xl font-bold tracking-tight mb-2"></h2>
				<div class="flex flex-auto justify-end items-end gap-2 whitespace-nowrap">
					<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-haspopup="menu" aria-expanded={sortOpen ? 'true' : 'false'} id="companies-sort" class={button('outline', 'sm', 'h-9')} onClick={() => {
						sortOpen = !sortOpen;
						if (sortOpen) placePopup('companies-sort', 'companies-sort-pos', 'bottom', 'start');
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
					<a class={button('outline')} aria-label="New Company" href="/companies/create">
						<PlusIcon />
						New Company
					</a>
				</div>
			</div>
			<form class="flex flex-row justify-start items-end gap-x-2 gap-y-3 pointer-events-none flex-wrap [&_.form-helper-text]:hidden"></form>
			<div class="my-2">
				<div class="w-full flex flex-row gap-8">
					<div class="w-52 min-w-52 flex flex-col gap-8">
						<form onSubmit={(event: SubmitEvent) => event.preventDefault()}>
							<div class="flex flex-grow relative mt-auto">
								<div data-slot="form-item" class="grid gap-2 flex-grow" role="group">
									<input id="companies-q" data-slot="form-control" placeholder="Search" aria-invalid="false" class={input()} value={page.list.q} name="q" onChange={search} />
								</div>
								<SearchIcon cls="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4" />
							</div>
						</form>
						<div class="flex flex-col gap-2">
							<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><BuildingIcon cls="h-4 w-4" />Size</h3>
							<div class="flex md:flex-col flex-wrap items-start pl-4">
								@for (const f of page.list.sizes; key f.key) {
									<button type="button" tabindex="0" data-slot="button" class={toggleClass(f.active)} onClick={() => setFilter(f.value)}>
										{f.label}
										<span hidden={!f.active}><CircleXIcon cls="opacity-50" /></span>
									</button>
								}
							</div>
						</div>
						<div class="flex flex-col gap-2">
							<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><TruckIcon cls="h-4 w-4" />Sector</h3>
							<div class="flex md:flex-col flex-wrap items-start pl-4">
								@for (const f of page.list.sectors; key f.key) {
									<button type="button" tabindex="0" data-slot="button" class={toggleClass(f.active)} onClick={() => setFilter(f.value)}>
										{f.label}
										<span hidden={!f.active}><CircleXIcon cls="opacity-50" /></span>
									</button>
								}
							</div>
						</div>
						<div class="flex flex-col gap-2">
							<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><UsersIcon cls="h-4 w-4" />Account manager</h3>
							<div class="flex md:flex-col flex-wrap items-start pl-4">
								@for (const f of page.list.managers; key f.key) {
									<button hidden={f.key !== 'me' && !page.me.administrator} type="button" tabindex="0" data-slot="button" class={toggleClass(f.active)} onClick={() => setFilter(f.value)}>
										<span class="min-w-0 truncate">{f.label}</span>
										<span hidden={!f.active}><CircleXIcon cls="opacity-50" /></span>
									</button>
								}
							</div>
						</div>
					</div>
					<div class="flex flex-col flex-1 gap-4">
						<div class="w-full gap-2 grid" style={GRID}>
							@for (const c of page.list.cards; key c.id) {
								<a class="no-underline" href={`/companies/${c.id}/show`}>
									<div data-slot="card" data-size="default" class={CARD}>
										<div class="flex flex-col items-center gap-1">
											<Avatar src={c.logo} first={c.initial} cls="w-10 h-10" fallbackCls="text-sm" />
											<div class="text-center mt-1">
												<h6 class="text-sm font-medium">{c.name}</h6>
												<p class="text-xs text-muted-foreground">{c.sector}</p>
											</div>
										</div>
										<div class="flex flex-row w-full justify-between gap-2">
											<div class="flex items-center">
												<div class={GROUP} hidden={!c.contacts.length}>
													@for (const p of c.contacts; key p.id) {
														<Avatar src={p.avatar} first={p.first} second={p.last} cls="w-[25px] h-[25px]" fallbackCls="text-[10px]" title={p.title} />
													}
													<span class="relative flex size-8 shrink-0 overflow-hidden rounded-full w-[25px] h-[25px]" data-slot="avatar" hidden={!c.more}>
														<span class="bg-muted flex size-full items-center justify-center rounded-full text-[10px]">{c.more}</span>
													</span>
												</div>
											</div>
											<div class="flex items-center ml-2 gap-0.5" hidden={!c.hasDeals}>
												<HandshakeIcon cls="w-4 h-4 text-muted-foreground" />
												<span class="text-sm font-medium">{c.deals}</span>
												<span class="text-xs text-muted-foreground">{c.dealsLabel}</span>
											</div>
										</div>
									</div>
								</a>
							}
							<div class="p-2" hidden={page.list.cards.length > 0}>No companies found</div>
						</div>
					</div>
				</div>
			</div>
			<div onPagechange={(event: Event) => void goTo('/companies', { ...current(), page: Number((event as CustomEvent).detail) })} onPerpagechange={(event: Event) => void goTo('/companies', { ...current(), perPage: Number((event as CustomEvent).detail), page: 1 })}>
				<Pagination info={page.list.info} options={PER_PAGE} />
			</div>
			<div data-base-ui-portal="" hidden={!sortOpen}>
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (sortOpen = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="companies-sort-pos">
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
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}
