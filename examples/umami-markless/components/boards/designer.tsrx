import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { lucide } from '@markless/ui';
import type { DesignView } from '../../server/pages/boards.ts';
import type { TileView } from '../../server/pages/board-tiles.ts';
import { api, errorText } from '../../lib/api.ts';
import { addColumn, addRow, layoutOf, measured, moved, moveRow, removeColumn, removeRow, setPart, type Row } from '../../lib/board-layout.ts';
import { isLive, partOf, type Config } from '../../lib/board-parts.ts';
import { t } from '../../lib/i18n.ts';
import { toast } from '../../lib/toasts.ts';
import { button, card } from '../../lib/ui.ts';
import { PageHeader } from '../page.tsrx';
import { Spinner } from '../loading.tsrx';
import { BoardControls } from './board-view.tsrx';
import { PartDialog } from './part-dialog.tsrx';
import { AskedTile } from './tile.tsrx';

type Drag = { readonly way: 'row' | 'column'; readonly row: string; readonly at: number; readonly x: number; readonly y: number; readonly width: number; readonly rows: readonly Row[] };
type Shown = { readonly key: string; readonly row: string; readonly style: string; readonly title: string; readonly about: string; readonly empty: boolean; readonly canRemove: boolean; readonly live: boolean; readonly wanted: string; readonly first: TileView | null };

/** Lays a board out: rows and tiles are added, moved, sized and filled here, and saved together. */
export function Designer({ view }: { view: DesignView }) @{
	let rows = state<readonly Row[]>(view.rows);
	let over = state('');
	let drag = state<Drag | null>(null);
	let editing = state('');
	let busy = state(false);
	const place = computed(() => layoutOf(rows));
	const tiles = computed(() => layoutOf(rows).tiles.map(({ config, ...tile }): Shown => {
		const before = view.rows.flatMap(({ columns }) => columns).find(({ id }) => id === tile.key)?.component;
		const own = config?.entityId ? { entityType: config.entityType, entityId: config.entityId } : config?.websiteId ? { entityType: 'website', entityId: config.websiteId } : null;
		const entity = view.entity.entityId ? view.entity : own;
		const shown = config && (entity || partOf(config.type)?.free);
		return { ...tile, title: config?.title ?? '', about: config?.description ?? '', empty: !config, live: !!config && isLive(config.type), wanted: shown ? JSON.stringify({ config: { type: config.type, props: config.props }, entity }) : '', first: shown && JSON.stringify(before) === JSON.stringify(config) ? (view.tiles.find(({ key }) => key === tile.key)?.tile ?? null) : null };
	}));
	const grips = computed(() => layoutOf(rows).grips);
	const tools = computed(() => layoutOf(rows).tools.map((one) => ({ ...one, on: one.key === over })));
	const config = computed<Config | null>(() => rows.flatMap(({ columns }) => columns).find(({ id }) => id === editing)?.component ?? null);
	const act = (name: string, id: string) => {
		const tile = rows.flatMap((row) => row.columns.map((column) => ({ row: row.id, ...column }))).find((one) => one.id === id);
		if (name === 'part') editing = id;
		else if (name === 'clear' && tile) rows = tile.component ? setPart(rows, id, null) : removeColumn(rows, tile.row, id);
		else if (name === 'up') rows = moveRow(rows, id, -1);
		else if (name === 'down') rows = moveRow(rows, id, 1);
		else if (name === 'column') rows = addColumn(rows, id);
		else if (name === 'remove') rows = removeRow(rows, id);
		else if (name === 'row') rows = addRow(rows);
	};
	<div class="flex flex-col">
		<PageHeader title={view.title}>
			<div class="flex flex-row gap-3">
				<button type="button" class={button('quiet')} onClick={() => navigate(view.home as never)}>{t('label.cancel')}</button>
				<button type="button" class={button('primary')} disabled={busy} aria-busy={busy} onClick={async () => {
					busy = true;
					try {
						const { type, name, description, parameters } = view.board;
						await api.post(view.save, { type, name: view.save === '/dashboard' ? t('label.dashboard') : name || t('label.untitled'), description, parameters: { ...parameters, rows: measured(rows) } });
						toast(t('message.saved'));
						await navigate(view.home as never);
					} catch (error) {
						toast(errorText(error));
					} finally {
						busy = false;
					}
				}}><span class="inline-flex" hidden={!busy}><Spinner size="w-4 h-4" /></span>{t('label.save')}</button>
			</div>
		</PageHeader>
		<BoardControls controls={view.controls} search={view.search} />
		<div class="designer" style={`height:${place.height}px`} data-dragging={drag?.way} onClick={(event: MouseEvent) => {
			const { act: name = '', id = '' } = (event.target as HTMLElement).closest<HTMLElement>('[data-act]')?.dataset ?? {};
			if (name) act(name, id);
		}} onPointerover={(event: PointerEvent) => {
			const row = (event.target as HTMLElement).closest<HTMLElement>('[data-row]')?.dataset.row ?? '';
			if (row !== over) over = row;
		}} onPointerleave={() => (over = '')} onPointerdown={(event: PointerEvent) => {
			const grip = (event.target as HTMLElement).closest<HTMLElement>('[data-grip]');
			if (!grip) return;
			grip.setPointerCapture(event.pointerId);
			drag = { way: grip.dataset.grip as Drag['way'], row: grip.dataset.of ?? '', at: Number(grip.dataset.at), x: event.clientX, y: event.clientY, width: (event.currentTarget as HTMLElement).clientWidth, rows };
		}} onPointermove={(event: PointerEvent) => {
			if (drag) rows = moved(drag.rows, drag, drag.way === 'row' ? event.clientY - drag.y : event.clientX - drag.x, drag.width);
		}} onPointerup={() => (drag = null)} onPointercancel={() => (drag = null)} onKeydown={(event: KeyboardEvent) => {
			const grip = (event.target as HTMLElement).closest<HTMLElement>('[data-grip]');
			if (!grip) return;
			const way = grip.dataset.grip as Drag['way'];
			const by = way === 'row' ? { ArrowUp: -1, ArrowDown: 1 }[event.key] : { ArrowLeft: -1, ArrowRight: 1 }[event.key];
			if (!by) return;
			event.preventDefault();
			const box = event.currentTarget as HTMLElement;
			rows = moved(rows, { way, row: grip.dataset.of ?? '', at: Number(grip.dataset.at) }, by * 0.05 * (way === 'row' ? box.clientHeight : box.clientWidth), box.clientWidth);
		}}>
			@for (const tile of tiles; key tile.key) {
				<DesignTile tile={tile} search={view.search} canEdit={view.canEdit} />
			}
			<div class="contents">
			@for (const grip of grips; key grip.key) {
				<div role="separator" tabindex="0" class="grip" style={grip.style} data-grip={grip.way} data-of={grip.row} data-at={grip.at} aria-orientation={grip.way === 'row' ? 'horizontal' : 'vertical'} aria-valuenow={grip.now} aria-label="Resize"><lucide.gripvertical class="w-4 h-4" /></div>
			}
			</div>
			<div class="contents">
			@for (const one of tools; key one.key) {
				<div class="row-tools bg-surface-sunken rounded-[var(--zen-radius)] p-2 flex flex-col gap-1" style={one.style} data-row={one.key} hidden={!view.canEdit || !one.on}>
					<button type="button" class={button('outline')} data-hint="Move row up" aria-label="Move row up" data-act="up" data-id={one.key} disabled={one.first}><lucide.chevronup class="w-4 h-4" /></button>
					<button type="button" class={button('outline')} data-hint="Add column" data-hint-side="left" aria-label="Add column" data-act="column" data-id={one.key} disabled={one.full}><lucide.plus class="w-4 h-4" /></button>
					<button type="button" class={button('outline')} data-hint="Remove row" data-hint-side="left" aria-label="Remove row" data-act="remove" data-id={one.key}><lucide.minus class="w-4 h-4" /></button>
					<button type="button" class={button('outline')} data-hint="Move row down" data-hint-side="bottom" aria-label="Move row down" data-act="down" data-id={one.key} disabled={one.last}><lucide.chevrondown class="w-4 h-4" /></button>
				</div>
			}
			</div>
			<div style={`position:absolute;left:0;top:${place.end + 12}px`} hidden={!view.canEdit}><button type="button" class={button('outline')} data-hint="Add row" data-hint-side="right" aria-label="Add row" data-act="row"><lucide.plus class="w-4 h-4" /></button></div>
		</div>
		<PartDialog open={editing !== ''} view={view} config={config} onSave={(next: Config) => {
			rows = setPart(rows, editing, next);
			editing = '';
		}} onClose={() => (editing = '')} />
	</div>
}

function DesignTile({ tile, search, canEdit }: { tile: Shown; search: string; canEdit: boolean }) @{
	<div class={`${card} design-tile`} style={tile.style} data-row={tile.row} data-empty={tile.empty ? '' : undefined}>
		<h2 class="font-semibold tracking-tight text-2xl" hidden={!tile.title}>{tile.title}</h2>
		<span class="text-sm text-fg-muted" hidden={!tile.about}>{tile.about}</span>
		<div class={tile.empty ? 'tile-tools flex flex-row gap-1' : 'tile-tools flex flex-row gap-1 p-2 rounded-[var(--zen-radius)] bg-surface-sunken'} hidden={!canEdit}>
			<button type="button" class={button('outline')} data-hint={t(tile.empty ? 'label.select-component' : 'label.edit')} aria-label={t(tile.empty ? 'label.select-component' : 'label.edit')} data-act="part" data-id={tile.key}><span class="inline-flex" hidden={!tile.empty}><lucide.plus class="w-4 h-4" /></span><span class="inline-flex" hidden={tile.empty}><lucide.pencil class="w-4 h-4" /></span></button>
			<button type="button" class={button('outline')} data-hint={t('label.remove')} aria-label={t('label.remove')} data-act="clear" data-id={tile.key} hidden={tile.empty && !tile.canRemove}><lucide.x class="w-4 h-4" /></button>
		</div>
		<div class="flex flex-col" style="flex-grow:1;overflow:auto;min-height:0" hidden={!tile.wanted}>
			<AskedTile first={tile.first} wanted={tile.wanted} live={tile.live} search={search} />
		</div>
	</div>
}
