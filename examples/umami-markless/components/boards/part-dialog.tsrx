import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { DesignView } from '../../server/pages/boards.ts';
import { api } from '../../lib/api.ts';
import { onOpen } from '../../lib/behaviors.ts';
import { LIMITS, linesOf, PARAMS, partOf, startOf, typesOf, type Config, type PartField, type Props } from '../../lib/board-parts.ts';
import { NO_TILE } from '../../lib/empty.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { areaBox, button, fieldArea, fieldBox, fieldInput } from '../../lib/ui.ts';
import { Choose, type Choice } from '../choice.tsrx';
import { Dialog } from '../dialog.tsrx';
import { EntityField } from '../entity-field.tsrx';
import { Dots } from '../loading.tsrx';
import { PickSelect } from '../pick-select.tsrx';
import { PartIcon } from './part-icon.tsrx';
import { Tile } from './tile.tsrx';

const HINT = 'text-sm text-fg-muted';
const MIDDLE = 'flex flex-col justify-center items-center text-fg-muted text-sm';
type EventField = { readonly event: string; readonly name: string; readonly type: number };
const withSaved = (names: readonly string[], saved: string) => (saved && !names.includes(saved) ? [saved, ...names] : [...new Set(names)]);

const settingsOf = (props: Props) => {
	const value = (name: PartField) => String(props[name] ?? '');
	return { reportId: value('reportId'), eventName: value('eventName'), propertyName: value('propertyName'), param: value('param'), type: value('type'), limit: value('limit'), currency: value('currency'), text: value('text') };
};

/** Chooses what a tile shows: about which site, which part, with what settings, and how it will look. */
export function PartDialog({ open, view, config, onSave, onClose }: { open: boolean; view: DesignView; config: Config | null; onSave: (config: Config) => void; onClose: () => void }) @{
	let kind = state('website');
	let id = state('');
	let part = state('');
	let title = state('');
	let about = state('');
	let props = state<Props>({});
	let reports = state<readonly Choice[] | null>(null);
	let events = state<readonly EventField[] | null>(null);
	const chosen = computed(() => partOf(part));
	const fields = computed<readonly PartField[]>(() => partOf(part)?.fields ?? []);
	const lines = computed(() => linesOf(kind, part));
	const entity = computed(() => (id ? { entityType: kind, entityId: id } : null));
	const settings = computed(() => settingsOf(props));
	const types = computed(() => typesOf(part, kind));
	const eventNames = computed(() => withSaved((events ?? []).map(({ event }) => event), String(props.eventName ?? '')));
	const properties = computed(() => withSaved(props.eventName ? (events ?? []).filter(({ event }) => event === props.eventName).map(({ name }) => name) : [], String(props.propertyName ?? '')));
	const isFree = computed(() => !!partOf(part)?.free);
	const canSave = computed(() => !!part && (!!partOf(part)?.free || !!id) && (partOf(part)?.fields ?? []).every((name) => !['reportId', 'eventName', 'propertyName'].includes(name) || !!props[name]));
	const preview = computed(async () => {
		const free = !!partOf(part)?.free;
		if (free) return { ...NO_TILE, kind: 'text' as const, text: String(props.text ?? '') };
		if (!open || !part || !id) return NO_TILE;
		return loadPart('tile', { website: id, query: view.search }, { config: JSON.stringify({ type: part, props }), entity: JSON.stringify({ entityType: kind, entityId: id }), preview: 'yes' });
	});
	/** The saved goals or funnels, or what the events carry, of the site that is chosen. */
	const lists = async (part: string, site: string) => {
		reports = null;
		events = null;
		if (!site) return;
		if (part === 'Goal' || part === 'Funnel') {
			const { data } = await api.get(`/websites/${site}/${part === 'Goal' ? 'goals' : 'funnels'}`, { pageSize: 1000 });
			reports = data.map((saved: { id: string; name: string }) => ({ value: saved.id, label: saved.name }));
		} else if (part === 'EventProperties') events = (await loadPart('events', { website: site, query: view.search }, { tab: 'properties' })).fields ?? [];
	};
	const choose = (type: string) => {
		const found = partOf(type);
		if (!found) return;
		part = type;
		props = startOf(found, kind);
		title = found.name;
		about = '';
		lists(type, id);
	};
	<Dialog small title={t('label.select-component')} width="1200px" open={open} onChange={(next: boolean) => next || onClose()}>
		<div class="flex flex-col gap-4" attach={onOpen(open)} onOpened={() => {
			const start = config?.entityId ? { kind: config.entityType ?? 'website', id: config.entityId } : config?.websiteId ? { kind: 'website', id: config.websiteId } : { kind: view.entity.entityType || 'website', id: view.entity.entityId };
			kind = start.kind;
			id = start.id;
			part = config?.type ?? '';
			props = config ? { ...partOf(config.type)?.props, ...config.props } : {};
			title = config ? (config.title ?? partOf(config.type)?.name ?? '') : '';
			about = config?.description ?? '';
			lists(part, id);
		}}>
			<div class="part-columns flex flex-row gap-6">
				<div class="part-settings flex flex-col gap-3">
					<span class="text-sm font-bold">{t('label.properties')}</span>
					<div class="contents" hidden={!view.isOpen || isFree}>
						<div class="flex flex-col gap-2"><span class={HINT}>{t('label.type')}</span><Choose value={kind} name={t('label.type')} width="100%" options={[{ value: 'website', label: t('label.website') }, { value: 'pixel', label: t('label.pixel') }, { value: 'link', label: t('label.link') }]} onChange={(next: string) => {
							kind = next;
							id = '';
							part = '';
							props = {};
							title = '';
							about = '';
						}} /></div>
						<div class="flex flex-col gap-2"><span class={HINT}>{t(`label.${kind}`)}</span><EntityField kind={kind} value={id} from={view.from} onChange={(next: string) => {
							// An event and its property belong to one site
							const { eventName: _event, propertyName: _name, dataType: _type, ...rest } = props;
							props = rest;
							id = next;
							lists(part, next);
						}} /></div>
					</div>
					<div class="flex flex-col gap-2"><span class={HINT}>{t('label.title')}</span><div class={fieldBox}><input class={fieldInput} value={title} autocomplete="off" aria-label={t('label.title')} onInput={(event: InputEvent) => (title = (event.currentTarget as HTMLInputElement).value)} /></div></div>
					<div class="flex flex-col gap-2"><span class={HINT}>{t('label.description')}</span><div class={fieldBox}><input class={fieldInput} value={about} autocomplete="off" aria-label={t('label.description')} onInput={(event: InputEvent) => (about = (event.currentTarget as HTMLInputElement).value)} /></div></div>
					<div class="flex flex-col gap-2" hidden={!fields.includes('reportId')}>
						<span class={HINT}>{part === 'Funnel' ? 'Saved funnel' : 'Saved goal'}</span>
						<Choose value={settings.reportId} name="Saved item" width="100%" options={reports ?? []} onChange={(reportId: string) => (props = { ...props, reportId })} />
						<div hidden={reports !== null || !id}><Dots /></div>
						<span class="text-xs text-fg-muted" hidden={reports === null || reports.length > 0}>No saved items found.</span>
					</div>
					<div hidden={!fields.includes('eventName')}><PickSelect label={t('label.event')} value={settings.eventName} options={eventNames} placeholder={t('label.select-event')} onChange={(eventName: string) => {
						const kept = (events ?? []).find((one) => one.event === eventName && one.name === props.propertyName);
						props = { ...props, eventName, propertyName: kept ? kept.name : '', dataType: kept?.type };
					}} /></div>
					<div hidden={!fields.includes('eventName') || events !== null || !id}><Dots /></div>
					<div hidden={!fields.includes('propertyName')}><PickSelect label={t('label.property')} value={settings.propertyName} options={properties} placeholder={t('label.select-property')} onChange={(propertyName: string) => (props = { ...props, propertyName, dataType: (events ?? []).find((one) => one.event === props.eventName && one.name === propertyName)?.type })} /></div>
					<div class="flex flex-col gap-2" hidden={!fields.includes('param')}><span class={HINT}>UTM param</span><Choose value={settings.param} name="UTM param" width="100%" options={PARAMS} onChange={(param: string) => (props = { ...props, param })} /></div>
					<div class="flex flex-col gap-2" hidden={!fields.includes('type')}><span class={HINT}>Metric type</span><Choose value={settings.type} name="Metric type" width="100%" options={types} onChange={(type: string) => (props = { ...props, type })} /></div>
					<div class="flex flex-col gap-2" hidden={!fields.includes('limit')}><span class={HINT}>Rows</span><Choose value={settings.limit} name="Rows" width="100%" options={LIMITS} onChange={(limit: string) => (props = { ...props, limit })} /></div>
					<div class="flex flex-col gap-2" hidden={!fields.includes('currency')}><span class={HINT}>Currency</span><Choose value={settings.currency} name="Currency" width="100%" options={view.currencies} onChange={(currency: string) => (props = { ...props, currency })} /></div>
					<div class="flex flex-col gap-2" hidden={!fields.includes('text')}><span class={HINT}>Text</span><div class={areaBox}><textarea class={fieldArea} style="min-height:200px" aria-label="Text" value={settings.text} onInput={(event: InputEvent) => (props = { ...props, text: (event.currentTarget as HTMLTextAreaElement).value })}></textarea></div></div>
				</div>
				<div class="part-list flex flex-col gap-3">
					<span class="text-sm font-bold">Components</span>
					<div class="part-box border-l border-edge pl-4">
						<div class="flex flex-col gap-1" hidden={!id} onClick={(event: MouseEvent) => {
							const type = (event.target as HTMLElement).closest<HTMLElement>('[data-part]')?.dataset.part;
							if (type) choose(type);
						}} onKeydown={(event: KeyboardEvent) => {
							const type = (event.target as HTMLElement).dataset.part;
							if (!type || (event.key !== 'Enter' && event.key !== ' ')) return;
							event.preventDefault();
							choose(type);
						}}>
							@for (const line of lines; key line.key) {
								<div>
									<span class="text-sm text-fg-muted font-bold part-head" hidden={!line.head}>{line.name}</span>
									<div role="button" tabindex="0" class="part-line flex flex-row gap-3 px-3 py-2 rounded-[var(--zen-radius)] cursor-pointer hover:bg-surface-sunken" data-part={line.key} aria-pressed={line.on ? 'true' : 'false'} hidden={line.head}>
										<PartIcon name={line.icon} />
										<span class="flex flex-col gap-1"><span class={line.on ? 'text-sm font-bold' : 'text-sm'}>{line.name}</span><span class="text-xs text-fg-muted">{line.about}</span></span>
									</div>
								</div>
							}
						</div>
						<div class={MIDDLE} style="height:100%" hidden={!!id}>{t('message.select-board-entity-first')}</div>
					</div>
				</div>
				<div class="part-preview flex flex-col gap-3">
					<span class="text-sm font-bold">Preview</span>
					<div class="part-box border-l border-edge pl-4 flex flex-col">
						<div class={MIDDLE} style="height:100%" hidden={!!id && !!chosen}>{id ? t('message.select-component-preview') : t('message.select-board-entity-first')}</div>
						<div class="flex flex-col" style="flex-grow:1" hidden={!id || !chosen}>
							@try {
								<Tile tile={preview} />
							} @pending {
								<Dots />
							} @catch {
								<p role="alert">{t('message.error')}</p>
							}
						</div>
					</div>
				</div>
			</div>
			<div class="flex flex-row justify-end gap-2 pt-4">
				<button type="button" class={button('quiet')} onClick={() => onClose()}>{t('label.cancel')}</button>
				<button type="button" class={button('primary')} disabled={!canSave} onClick={() => {
					const found = partOf(part);
					if (!found) return;
					onSave({ type: part, ...(!found.free && view.isOpen && entity && { entityType: kind as 'website', entityId: id }), title, description: about, ...(Object.keys(props).length > 0 && { props }) });
				}}>{t('label.save')}</button>
			</div>
		</div>
	</Dialog>
}
