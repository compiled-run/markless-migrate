import type { Children } from '@markless/core';
import { computed, element, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { GridView } from '../server/grid.ts';
import { sortBy } from '../lib/address.ts';
import { openRowMenu, stepMenu } from '../lib/row-menu.ts';
import { t } from '../lib/i18n.ts';
import { headCell, menuItem, menuPopup } from '../lib/ui.ts';
import { CardsButton, Pager, SearchField, SortLabel } from './data-grid.tsrx';

const HEAD = `${headCell} head-cell`;
const NO_PAGER = { records: '', pages: '', page: 1, first: true, last: true };

/**
 * The cells hold no component of the port's own: a list inside a row stays empty when the row arrives later and an inner
 * row holds one (umami-LOG.md, finding 36). So the lightning is written out here. The links are plain for the same
 * reason, with what `<Link prefetch="intent">` writes: a list of sites would otherwise have their heavy pages made ahead.
 */
/** The original's DataGrid: search, table or cards, pages; `bare` is the table and its pages alone, `plain` one that is a table on a phone too. What a row offers is told by its action's and the row's id. */
export function Grid({ grid, onAction, bare = false, plain = false, children }: { grid: GridView; bare?: boolean; plain?: boolean; onAction?: (pressed: { action: string; row: string; button?: HTMLElement }) => void; children?: Children }) @{
	let chosen = state('');
	// Named: handed on as `grid.search` it is undefined in the field (umami-LOG.md, finding 66)
	const search = computed(() => grid.search);
	const menu = element<HTMLDivElement>();
	<div class="flex flex-col gap-4" style={bare ? undefined : 'min-height:300px'} data-grid data-cards={grid.cards ? '' : undefined}>
		<div class="flex flex-row flex-wrap items-center gap-[var(--zen-gap)]" hidden={bare}>
			<div class="grid-search" hidden={!grid.canSearch}><SearchField value={search} /></div>
			<div class="grid-actions flex flex-row items-center gap-[var(--zen-gap)]">{children}<CardsButton /></div>
		</div>
		<div style="display:grid;grid-template-columns:minmax(0, 1fr);overflow-x:auto" hidden={!!grid.empty} onClick={(event: MouseEvent) => {
			const pressed = (event.target as HTMLElement).closest<HTMLElement>('[data-action], [data-sort]');
			if (!pressed) return;
			if (pressed.dataset.sort) return sortBy(pressed.dataset.sort, pressed.dataset.first === 'desc' ? 'desc' : 'asc');
			const row = pressed.dataset.row ?? '';
			if (pressed.dataset.action === 'menu') {
				chosen = row;
				openRowMenu(menu, pressed);
			} else onAction?.({ action: pressed.dataset.action ?? '', row, button: pressed });
		}}>
			<table data-slot="table" role="table" class={plain ? 'grid w-full relative text-sm' : 'data-table grid w-full relative text-sm'} style={`--grid-cols:${grid.template}`}>
				<thead role="rowgroup">
					<tr role="row" class="grid-row border-b border-edge">
						@for (const column of grid.columns; key column.key) {
							<th role="columnheader" scope="col" class={HEAD} data-end={column.end ? '' : undefined}>
								@if (column.sort) {
									<SortLabel label={column.label} name={column.sort} first={column.first} sorted={column.sorted} />
								} @else {
									<span>{column.label}</span>
								}
							</th>
						}
					</tr>
				</thead>
				<tbody role="rowgroup" class="contents">
					@for (const row of grid.rows; key row.key) {
						<tr role="row" class="grid-row border-b border-edge-muted min-h-10">
							@for (const item of row.cells; key item.key) {
								<td role="cell" class="cell" data-end={item.end ? '' : undefined}>
									<span class="card-name">
										<span hidden={!!item.sort}>{item.label}</span>
										<button type="button" class="card-sort" data-sort={item.sort} data-first={item.first} data-sorted={item.sorted} aria-pressed={item.sorted ? 'true' : 'false'} hidden={!item.sort}>{item.label}<span class="card-arrows" aria-hidden="true"><span class="glyph" data-icon="up"></span><span class="glyph" data-icon="down"></span></span></button>
									</span>
									<div class="cell-line-up">
										<span class="cell-lead" hidden={!item.lead}><span class="glyph" data-icon={item.glyph}></span>{item.lead}</span>
										<a href={item.face ? item.href : undefined} data-markless-router-prefetch="intent" class="shrink-0" hidden={!item.face}><img src={item.face ? `/api/view/avatar/${item.face}` : undefined} alt="Avatar" width="32" height="32" loading="lazy" style="border-radius:100%;width:32px" /></a>
										<span class="glyph" data-icon="help" hidden={item.glyph !== 'help'}></span>
										<img src={item.icon || undefined} class={item.icon.includes('/country/') ? '' : 'grid-icon'} alt="" hidden={!item.icon} onError={(event: Event) => ((event.currentTarget as HTMLElement).style.visibility = 'hidden')} />
										<span class="text-sm truncate grid-text" title={item.title || item.text} data-look={item.look} hidden={!!item.face || !!item.line}><a href={item.href || undefined} data-markless-router-prefetch="intent" target={item.out ? '_blank' : undefined} rel={item.out ? 'noreferrer noopener' : undefined}>{item.text}</a></span>
										<a href={item.glyph === 'out' ? item.href : undefined} target="_blank" rel="noreferrer noopener" class="shrink-0 text-fg-muted" aria-label={item.text} hidden={item.glyph !== 'out'}><span class="glyph" data-icon="out"></span></a>
										<svg class="cell-line" viewBox="0 0 96 24" preserveAspectRatio="none" role="img" aria-label={item.title} hidden={!item.line}><title>{item.title}</title><polyline points={item.line}></polyline></svg>
										<button type="button" class="cell-button" aria-label={t('label.properties')} data-action="data" data-row={item.data} hidden={!item.data}><span class="glyph" data-icon="text"></span></button>
										<button type="button" class="cell-button" aria-label={t('label.replay')} data-action="play" data-row={item.play} hidden={!item.play}><span class="glyph" data-icon="play"></span></button>
									</div>
								</td>
							}
							<td role="cell" class="cell" data-end="" hidden={!row.edit && !row.remove}>
								<span class="card-name"></span>
								<div hidden={!row.menu}><button type="button" class="cell-button" aria-label={t('label.actions')} data-action="menu" data-row={row.key} data-href={row.href}><span class="glyph" data-icon="more"></span></button></div>
								<div class="flex flex-row items-center" hidden={row.menu}>
									<a class="cell-button" title={t('label.design')} aria-label={t('label.design')} href={row.design || undefined} data-markless-router-prefetch="intent" hidden={!row.design}><span class="glyph" data-icon="design"></span></a>
									<a class="cell-button" title={row.edit} aria-label={row.edit} data-test={row.menu ? undefined : 'link-button-edit'} href={row.href || undefined} data-markless-router-prefetch="intent" hidden={!row.edit || !row.href}><span class="glyph" data-icon="edit"></span></a>
									<button type="button" class="cell-button" title={row.edit} aria-label={row.edit} data-action="edit" data-row={row.key} hidden={!row.edit || !!row.href}><span class="glyph" data-icon="edit"></span></button>
									<button type="button" class="cell-button" title={row.remove} aria-label={row.remove} data-action="delete" data-row={row.key} hidden={!row.remove}><span class="glyph" data-icon="remove"></span></button>
								</div>
							</td>
						</tr>
					}
				</tbody>
			</table>
		</div>
		<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px;flex-grow:1" hidden={!grid.empty}>{grid.empty}</div>
		<Pager pager={grid.pager ?? NO_PAGER} />
		<div el={menu} popover="auto" role="menu" class={`${menuPopup} row-menu`} style="min-width:140px" onKeydown={(event: KeyboardEvent) => stepMenu(event)} onClick={(event: MouseEvent) => {
			const action = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action;
			menu?.hidePopover();
			if (action) onAction?.({ action, row: chosen });
		}}>
			<a role="menuitem" tabindex="-1" class={menuItem} data-test="link-button-edit"><span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.squarepen class="w-4 h-4" />{t('label.edit')}</span></a>
			<button type="button" role="menuitem" tabindex="-1" class={menuItem} data-action="delete" data-test="link-button-delete"><span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.trash class="w-4 h-4" />{t('label.delete')}</span></button>
		</div>
	</div>
}
