// /sales: acrm/sales/SalesList.tsx (administrators): users by first name, searchable, Admin and Disabled badges;
// a row opens the user's form.
import { computed } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { ArrowDownAZIcon } from '../../components/icons/arrow-down-a-z.tsrx';
import { ArrowUpZAIcon } from '../../components/icons/arrow-up-z-a.tsrx';
import { DownloadIcon } from '../../components/icons/download.tsrx';
import { PlusIcon } from '../../components/icons/plus.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { ListSearch } from '../../components/list-search.tsrx';
import { Pagination } from '../../components/pagination.tsrx';
import { getList, identity } from '../../lib/data.ts';
import { exportList } from '../../lib/export.ts';
import { goTo, pageInfo, readParams } from '../../lib/list-params.ts';
import { badge, button, table } from '../../lib/ui.ts';

const DEFAULTS = { sort: 'first_name', order: 'ASC', perPage: 10 } as const;
const SORT = '-ml-3 -mr-3 h-8 data-[state=open]:bg-accent cursor-pointer';
const COLUMNS = [
	{ field: 'first_name', label: 'First name' },
	{ field: 'last_name', label: 'Last name' },
	{ field: 'email', label: 'Email' },
];

export default function Sales({ url }: PageProps) @{
	const page = computed(async () => {
		const params = readParams(url.search, DEFAULTS);
		const list = await getList('sales', { filter: params.filter, sort: { field: params.sort, order: params.order }, pagination: { page: params.page, perPage: params.perPage } });
		return { me: (await identity())!, params, rows: list.data, info: pageInfo(params, list.total), q: String(params.filter.q ?? '') };
	});
	const current = () => readParams(url.search, DEFAULTS);
	const sortBy = (field: string) => {
		const p = current();
		void goTo('/sales', { ...p, sort: field, order: p.sort === field && p.order === 'ASC' ? 'DESC' : 'ASC', page: 1 });
	};
	const search = (event: Event) => {
		const p = current();
		const value = (event as CustomEvent<string>).detail;
		const filter = { ...p.filter };
		if (value) filter.q = value;
		else delete filter.q;
		void goTo('/sales', { ...p, filter, page: 1 });
	};

	@try {
		<Layout path={url.pathname} me={page.me}>
			<div class="flex justify-between items-start flex-wrap gap-2 my-2">
				<h2 class="text-2xl font-bold tracking-tight mb-2">Users</h2>
				<div class="flex flex-auto justify-end items-end gap-2 whitespace-nowrap">
					<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', 'cursor-pointer')} disabled={page.info.total === 0} data-disabled={(page.info.total === 0) ? '' : undefined} onClick={() => void exportList('sales', current())}>
						<DownloadIcon />
						Export
					</button>
					<a class={button('outline')} aria-label="New user" href="/sales/create">
						<PlusIcon />
						New user
					</a>
				</div>
			</div>
			<form class="flex flex-row justify-start items-end gap-x-2 gap-y-3 pointer-events-none flex-wrap [&_.form-helper-text]:hidden" onSubmit={(event: SubmitEvent) => event.preventDefault()} onListsearch={search}>
				<div data-source="q" class="filter-field flex flex-row pointer-events-auto gap-2 relative">
					<ListSearch id="sales-q" q={page.q} placeholder="Search" />
				</div>
			</form>
			<div class="my-2">
				<div class={page.info.total ? 'rounded-md border' : undefined}>
					<div hidden={page.info.total > 0} data-slot="alert" role="alert" class="group/alert relative grid w-full gap-0.5 rounded-lg border px-4 py-3 text-left text-sm bg-card text-card-foreground">
						<div data-slot="alert-description" class="text-sm text-balance text-muted-foreground md:text-pretty">No results found.</div>
					</div>
					<div hidden={page.info.total === 0} data-slot="table-container" class={table.container}>
						<table data-slot="table" class={table.table}>
							<thead data-slot="table-header" class={table.header}>
								<tr data-slot="table-row" class={table.row}>
									@for (const c of COLUMNS; key c.field) {
										<th data-slot="table-head" class={table.head}>
											<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip={`Sort by ${c.label.charAt(0).toLowerCase()}${c.label.slice(1)} ${page.params.sort === c.field && page.params.order === 'ASC' ? 'descending' : 'ascending'}`} data-field={c.field} data-base-ui-tooltip-trigger="" class={button('ghost', 'sm', SORT)} onClick={() => sortBy(c.field)}>
												<span>{c.label}</span>
												<span hidden={page.params.sort !== c.field || page.params.order !== 'ASC'}><ArrowDownAZIcon cls="ml-2 h-6 w-6" /></span>
												<span hidden={page.params.sort !== c.field || page.params.order !== 'DESC'}><ArrowUpZAIcon cls="ml-2 h-6 w-6" /></span>
											</button>
										</th>
									}
									<th data-slot="table-head" class={table.head}></th>
								</tr>
							</thead>
							<tbody data-slot="table-body" data-list-rows="" class={table.body}>
								@for (const s of page.rows; key s.id) {
									<tr data-slot="table-row" class={`${table.row} cursor-pointer`} data-ahead={`/sales/${s.id}`} onClick={() => void navigate(`/sales/${s.id}`)}>
										<td data-slot="table-cell" class={`${table.cell} py-1`}>{s.first_name}</td>
										<td data-slot="table-cell" class={`${table.cell} py-1`}>{s.last_name}</td>
										<td data-slot="table-cell" class={`${table.cell} py-1`}>{s.email}</td>
										<td data-slot="table-cell" class={`${table.cell} py-1`}>
											<div class="flex flex-row gap-1">
												@if (s.administrator) {
													<span data-slot="badge" data-variant="outline" class={badge('outline', 'border-blue-300 dark:border-blue-700')}>Admin</span>
												}
												@if (s.disabled) {
													<span data-slot="badge" data-variant="outline" class={badge('outline', 'border-orange-300 dark:border-orange-700')}>Disabled</span>
												}
											</div>
										</td>
									</tr>
								}
							</tbody>
						</table>
					</div>
				</div>
			</div>
			<div onPagechange={(event: Event) => void goTo('/sales', { ...current(), page: Number((event as CustomEvent).detail) })} onPerpagechange={(event: Event) => void goTo('/sales', { ...current(), perPage: Number((event as CustomEvent).detail), page: 1 })}>
				<Pagination info={page.info} />
			</div>
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}
