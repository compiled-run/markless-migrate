import type { Children } from '@markless/core';
import { element, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { GridView } from '../server/grid.ts';
import { openRowMenu, stepMenu } from '../lib/row-menu.ts';
import { t } from '../lib/i18n.ts';
import { button, cell, headCell, menuItem, menuPopup } from '../lib/ui.ts';
import { CardsButton, Pager, SearchField, SortLabel } from './data-grid.tsrx';

const HEAD = `${headCell} head-cell`;
const NO_PAGER = { records: '', pages: '', page: 1, first: true, last: true };

/**
 * The cells hold no component of the port's own: a list inside a row stays empty when the row arrives later and an inner
 * row holds one (umami-LOG.md, finding 36). So the lightning is written out here.
 */
/** The original's DataGrid: search, table or cards, pages; `bare` is the table and its pages alone. What a row offers is told by its action's and the row's id. */
export function Grid({ grid, onAction, bare = false, children }: { grid: GridView; bare?: boolean; onAction?: (pressed: { action: string; row: string; button?: HTMLElement }) => void; children?: Children }) @{
	let chosen = state('');
	const menu = element<HTMLDivElement>();
	<div class="flex flex-col gap-4" style={bare ? undefined : 'min-height:300px'} data-grid data-cards={grid.cards ? '' : undefined}>
		<div class="flex flex-row flex-wrap items-center gap-[var(--zen-gap)]" hidden={bare}>
			<div class="grid-search" hidden={!grid.canSearch}><SearchField value={grid.search} /></div>
			<div class="grid-actions flex flex-row items-center gap-[var(--zen-gap)]">{children}<CardsButton /></div>
		</div>
		<div style="display:grid;grid-template-columns:minmax(0, 1fr);overflow-x:auto" hidden={!!grid.empty} onClick={(event: MouseEvent) => {
			const pressed = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
			if (!pressed) return;
			const row = pressed.dataset.row ?? '';
			if (pressed.dataset.action === 'menu') {
				chosen = row;
				openRowMenu(menu, pressed);
			} else onAction?.({ action: pressed.dataset.action ?? '', row, button: pressed });
		}}>
			<table data-slot="table" role="table" class="data-table grid w-full relative text-sm" style={`--grid-cols:${grid.template}`}>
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
								<td role="cell" class={cell} data-label={item.label} data-end={item.end ? '' : undefined}>
									<div class="min-w-0 flex flex-row items-center gap-[var(--zen-gap)]" style="max-width:100%">
										<span class="flex flex-row items-center gap-2 shrink-0 text-sm text-nowrap" hidden={!item.lead}><span class="inline-flex" hidden={item.glyph !== 'event'}><svg viewBox="0 0 682.667 682.667" xmlns="http://www.w3.org/2000/svg" class="w-4 h-4"><defs><clipPath clipPathUnits="userSpaceOnUse" id="lightning"><path d="M0 512h512V0H0Z"></path></clipPath></defs><g clip-path="url(#lightning)" transform="matrix(1.33333 0 0 -1.33333 0 682.667)"><path d="M0 0h137.962L69.319-155.807h140.419L.242-482l55.349 222.794h-155.853z" style="fill:none;stroke:currentColor;stroke-width:30;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:10;stroke-dasharray:none;stroke-opacity:1" transform="translate(201.262 496.994)"></path></g></svg></span><span class="inline-flex" hidden={item.glyph !== 'view'}><lucide.eye class="w-4 h-4" /></span>{item.lead}</span>
										<a href={item.face ? item.href : undefined} class="shrink-0" hidden={!item.face}><img src={item.face ? `/api/view/avatar/${item.face}` : undefined} alt="Avatar" width="32" height="32" loading="lazy" style="border-radius:100%;width:32px" /></a>
										<span class="inline-flex shrink-0" hidden={item.glyph !== 'help'}><lucide.circlequestionmark size={16} /></span>
										<img src={item.icon || undefined} class={item.icon.includes('/country/') ? '' : 'grid-icon'} alt="" hidden={!item.icon} onError={(event: Event) => ((event.currentTarget as HTMLElement).style.visibility = 'hidden')} />
										<span class="text-sm truncate grid-text" title={item.title || item.text} data-look={item.look} hidden={!!item.face || !!item.line}><a href={item.href || undefined} target={item.out ? '_blank' : undefined} rel={item.out ? 'noreferrer noopener' : undefined}>{item.text}</a></span>
										<a href={item.glyph === 'out' ? item.href : undefined} target="_blank" rel="noreferrer noopener" class="shrink-0 text-fg-muted" aria-label={item.text} hidden={item.glyph !== 'out'}><lucide.externallink class="w-4 h-4" /></a>
										<div style="width:88px;max-width:100%;cursor:default" title={item.title} hidden={!item.line}><svg width="100%" height="24" viewBox="0 0 96 24" preserveAspectRatio="none" role="img" aria-label={item.title} style="display:block"><polyline points={item.line} fill="none" stroke="rgba(38,128,235,0.9)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></polyline></svg></div>
										<button type="button" class={button('quiet')} aria-label={t('label.properties')} data-action="data" data-row={item.data} hidden={!item.data}><lucide.filetext class="w-4 h-4" /></button>
									</div>
								</td>
							}
							<td role="cell" class={cell} data-end="" hidden={!row.edit && !row.remove}>
								<button type="button" class={button('quiet')} aria-label={t('label.actions')} data-action="menu" data-row={row.key} data-href={row.href} hidden={!row.menu}><lucide.ellipsis class="w-4 h-4" /></button>
								<div class="flex flex-row items-center" hidden={row.menu}>
									<a class={button('quiet')} title={t('label.design')} aria-label={t('label.design')} href={row.design || undefined} hidden={!row.design}><lucide.layoutdashboard class="w-4 h-4" /></a>
									<a class={button('quiet')} title={row.edit} aria-label={row.edit} data-test={row.menu ? undefined : 'link-button-edit'} href={row.href || undefined} hidden={!row.edit || !row.href}><lucide.squarepen class="w-4 h-4" /></a>
									<button type="button" class={button('quiet')} title={row.edit} aria-label={row.edit} data-action="edit" data-row={row.key} hidden={!row.edit || !!row.href}><lucide.squarepen class="w-4 h-4" /></button>
									<button type="button" class={button('quiet')} title={row.remove} aria-label={row.remove} data-action="delete" data-row={row.key} hidden={!row.remove}><lucide.trash class="w-4 h-4" /></button>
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
