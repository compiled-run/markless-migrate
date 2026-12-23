import { computed, type Children } from '@markless/core';
import { lucide } from '@markless/ui';
import type { Badge } from '../../server/pages/board-tiles.ts';
import type { BoardColumn, BoardRow, BoardView } from '../../server/pages/boards.ts';
import { t } from '../../lib/i18n.ts';
import { button, card } from '../../lib/ui.ts';
import { PageHeader } from '../page.tsrx';
import { Controls } from '../website/controls.tsrx';
import { AskedTile, Tile } from './tile.tsrx';

/** What a board or a tile is about. */
export function EntityBadge({ badge }: { badge: Badge | null }) @{
	<div class="bg-surface border border-edge rounded-full px-3 py-2 flex flex-row items-center gap-2" hidden={!badge}>
		<span class="inline-flex" hidden={badge?.kind !== 'pixel'}><lucide.grid2x2 class="w-4 h-4" /></span>
		<span class="inline-flex" hidden={badge?.kind !== 'link'}><lucide.link class="w-4 h-4" /></span>
		<img src={badge?.icon || undefined} width="16" height="16" alt="" class="w-4 h-4" hidden={!badge?.icon} onError={(event: Event) => ((event.currentTarget as HTMLElement).style.visibility = 'hidden')} />
		<span class="text-sm">{badge?.name ?? ''}</span>
	</div>
}

/** The controls of a board, over its tiles: none while nothing on it is about a site. */
export function BoardControls({ controls, search }: { controls: BoardView['controls']; search: string }) @{
	<div class="mb-4" hidden={controls.length === 0}>
		@for (const one of controls; key one.websiteId) {
			<Controls controls={one} search={search} />
		}
	</div>
}

/** The rows of a board, or of a visitor's dashboard. */
export function BoardBody({ rows, search }: { rows: readonly BoardRow[]; search: string }) @{
	<div class="flex flex-col gap-3">
		@for (const row of rows; key row.key) {
			<Row columns={row.columns} search={search} />
		}
	</div>
}

function Row({ columns, search }: { columns: readonly BoardColumn[]; search: string }) @{
	<div class="flex flex-row gap-3" style="width:100%;overflow-x:auto">
		@for (const column of columns; key column.key) {
			<Column column={column} search={search} />
		}
	</div>
}

function Column({ column, search }: { column: BoardColumn; search: string }) @{
	const still = computed(() => (column.live ? [] : [column]));
	const live = computed(() => (column.live ? [column] : []));
	<div style={`flex:${column.size} 1 0%;min-width:300px`}>
		<div class={card} style="height:100%" hidden={column.empty} data-tile={column.key}>
			<div class="flex flex-row justify-between items-center" hidden={!column.title && !column.badge}>
				<h2 class="font-semibold tracking-tight text-2xl">{column.title}</h2>
				<EntityBadge badge={column.badge} />
			</div>
			<span class="text-sm text-fg-muted" hidden={!column.about}>{column.about}</span>
			<div class="contents">
				@for (const one of live; key one.live) {
					<AskedTile first={one.tile} wanted={one.live} live={true} search={search} />
				}
			</div>
			<div class="contents">
				@for (const one of still; key one.key) {
					<Tile tile={one.tile} />
				}
			</div>
		</div>
	</div>
}

/** A board: its name and what can be done with it, the range, the tiles. */
export function Board({ view, actions = true, children }: { view: BoardView; actions?: boolean; children?: Children }) @{
	<div class="flex flex-col">
		<PageHeader title={view.name} description={view.about}>
			<div class="flex flex-row items-center gap-[var(--zen-gap)]">
				<EntityBadge badge={view.badge} />
				<a href={`${view.home}/design`} class={button()} hidden={!actions}><lucide.layoutdashboard class="w-4 h-4" />{t('label.design')}</a>
				<a href={`${view.home}/edit`} class={button()} hidden={!actions}><lucide.squarepen class="w-4 h-4" />{t('label.edit')}</a>
				{children}
			</div>
		</PageHeader>
		<BoardControls controls={view.controls} search={view.search} />
		<BoardBody rows={view.rows} search={view.search} />
	</div>
}
