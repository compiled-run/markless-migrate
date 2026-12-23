import { Link } from '@markless/router';
import { lucide } from '@markless/ui';
import type { WebsitesView } from '../../server/pages/websites.ts';
import { t } from '../../lib/i18n.ts';
import { button, cell, headCell } from '../../lib/ui.ts';
import { SortLabel } from '../data-grid.tsrx';

export function WebsitesTable({ rows, sorted, canEdit }: { rows: WebsitesView['rows']; sorted: WebsitesView['sorted']; canEdit: boolean }) @{
	<table data-slot="table" role="table" class="data-table grid w-full relative text-sm" style={canEdit ? '--grid-cols:1fr 1fr 1fr 180px 48px' : '--grid-cols:1fr 1fr 1fr 180px'}>
		<thead role="rowgroup">
			<tr role="row" class="grid-row border-b border-edge">
				<th role="columnheader" scope="col" class={headCell}><SortLabel label={t('label.name')} name="name" sorted={sorted.name} /></th>
				<th role="columnheader" scope="col" class={headCell}><SortLabel label={t('label.domain')} name="domain" sorted={sorted.domain} /></th>
				<th role="columnheader" scope="col" class={headCell}><span style="white-space:normal">{`${t('label.visitors')} (7d)`}</span></th>
				<th role="columnheader" scope="col" class={headCell}><SortLabel label={t('label.created')} name="createdAt" first="desc" sorted={sorted.created} /></th>
				<th role="columnheader" scope="col" class={headCell} hidden={!canEdit}></th>
			</tr>
		</thead>
		<tbody role="rowgroup" class="contents">
			@for (const row of rows; key row.id) {
				<tr role="row" class="grid-row border-b border-edge-muted min-h-10">
					<td role="cell" class={cell}>
						<span class="card-name"><SortLabel label={t('label.name')} name="name" sorted={sorted.name} /></span>
						<div class="min-w-0 flex flex-row items-center gap-3" style="width:100%">
							<span class="inline-flex items-center justify-center shrink-0"><img width="16" height="16" alt="" class="w-5 h-5 text-fg-muted" src={row.icon} hidden={!row.icon} /></span>
							<span title={row.name} class="text-sm truncate" style="max-width:100%"><Link href={row.href as '/websites'} prefetch="intent">{row.name}</Link></span>
						</div>
					</td>
					<td role="cell" class={cell}>
						<span class="card-name"><SortLabel label={t('label.domain')} name="domain" sorted={sorted.domain} /></span>
						<span title={row.domain} class="text-sm truncate" style="max-width:100%">{row.domain}</span>
					</td>
					<td role="cell" class={cell}>
						<span class="card-name">{`${t('label.visitors')} (7d)`}</span>
						<div title={row.visitors}>
							<svg width="100%" height="24" viewBox="0 0 96 24" preserveAspectRatio="none" role="img" aria-label={row.visitors} style="display:block;max-width:88px;cursor:default">
								<polyline points={row.line} fill="none" stroke="rgba(38,128,235,0.9)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></polyline>
							</svg>
						</div>
					</td>
					<td role="cell" class={cell}>
						<span class="card-name"><SortLabel label={t('label.created')} name="createdAt" first="desc" sorted={sorted.created} /></span>
						<span class="text-sm" title={row.createdAt}>{row.created}</span>
					</td>
					<td role="cell" class={cell} data-end="">
						<span class="card-name"></span>
						<div><a class={button('quiet')} data-test="link-button-edit" aria-label={t('label.edit')} href={row.edit} data-markless-router-prefetch="intent"><lucide.squarepen class="w-4 h-4" /></a></div>
					</td>
				</tr>
			}
		</tbody>
	</table>
}
