import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { Field, PropertyView } from '../../server/pages/properties.ts';
import { NO_CHART, NO_GRID } from '../../lib/empty.ts';
import { operatorText, type Row, savedProperties } from '../../lib/fields.ts';
import { filterForm } from '../../lib/filter-form.tsrx';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { button, card } from '../../lib/ui.ts';
import { BarChart } from '../charts/bar-chart.tsrx';
import { PieChart } from '../charts/pie-chart.tsrx';
import { Combo } from '../combo.tsrx';
import { Dialog } from '../dialog.tsrx';
import { PropertyFilters } from '../filters/field-filters.tsrx';
import { Grid } from '../grid.tsrx';
import { Dots } from '../loading.tsrx';
import { PickSelect } from '../pick-select.tsrx';
import { MetricList } from './metric-list.tsrx';
import { MetricsBar } from './metrics-bar.tsrx';

const NOTHING: PropertyView = { metrics: [], facts: [], chart: NO_CHART, rows: [], slices: [], listed: false };
const names = (fields: readonly Field[], pick: (field: Field) => string) => [...new Set(fields.map(pick))];

/** The data sent along with events, or about visitors: choose one, see its values and the rows that hold it. */
export function Properties({ source, fields, website, search }: { source: 'event' | 'session'; fields: readonly Field[]; website: string; search: string }) @{
	let event = state('');
	let name = state('');
	let filters = state<readonly Row[]>([]);
	const events = computed(() => names(fields, (field) => field.event));
	const own = computed(() => fields.filter((field) => field.event === event));
	const properties = computed(() => names(own, (field) => field.name));
	const type = computed(() => own.find((field) => field.name === name)?.type ?? 0);
	const ready = computed(() => (source === 'event' ? event !== '' : name !== ''));
	const wanted = computed(() => ({ source, event, name, type: String(type), filters: JSON.stringify(savedProperties(filters, source)) }));
	const one = computed(() => (type ? `${search} ${JSON.stringify(wanted)}` : ''));
	const listed = computed(() => (source === 'event' ? (event ? `${search} ${event} ${wanted.filters}` : '') : one));
	const property = computed(async () => ({ of: one, view: one ? await loadPart('property', { website, query: search }, wanted) : NOTHING }));
	const list = computed(async () => ({ of: listed, grid: listed ? await loadPart('property-rows', { website, query: search }, source === 'event' ? { ...wanted, name: '', type: '' } : wanted) : { ...NO_GRID, wide: '0' } }));
	const chips = computed(() => filters.map((row) => ({ id: row.id, label: row.name, operator: operatorText(row.operator), value: row.values.join(', ') })));
	const chartKey = computed(() => `${event}:${name}`);
	<div class="flex flex-col gap-6" style="min-width:0">
		<div class="grid gap-[var(--zen-gap)] cols mb-3 items-end" style="--cols:1fr;--cols-md:minmax(0, 1fr) auto;width:100%;min-width:0">
			<div class="property-picks grid gap-[var(--zen-gap)]" style="min-width:0">
				<div hidden={source !== 'event'} style="min-width:0"><PickSelect label={t('label.event')} value={event} options={events} placeholder={t('label.select-event')} onChange={(next: string) => {
					event = next;
					filters = [];
					if (!fields.some((field) => field.event === next && field.name === name)) name = '';
				}} /></div>
				<Combo label={t('label.property')} value={name} options={properties} disabled={source === 'event' && event === ''} onChange={(next: string) => (name = next)} />
			</div>
			<div hidden={!ready} class="mt-2 md:mt-0" style="min-width:0"><PropertyFilterButton source={source} website={website} event={event} scope={source === 'session' ? name : ''} rows={filters} onApply={(next: readonly Row[]) => (filters = next)} /></div>
		</div>
		<div class="border border-edge rounded-[var(--zen-radius)] p-2 flex flex-row flex-wrap justify-between items-center gap-[var(--zen-gap)]" hidden={!ready || chips.length === 0} onClick={(event: MouseEvent) => {
			const id = (event.target as HTMLElement).closest('button')?.dataset.id;
			if (id) filters = id === 'all' ? [] : filters.filter((row) => String(row.id) !== id);
		}}>
			<div class="md:w-auto flex flex-row flex-wrap items-center gap-2">
				@for (const chip of chips; key chip.id) {
					<div class="text-fg bg-interactive border border-edge rounded-[var(--zen-radius)] p-2 dark-theme flex flex-row justify-between items-center gap-4">
						<div class="flex flex-row items-center gap-2" style="max-width:min(500px, calc(100vw - 10rem));min-width:0;overflow:hidden">
							<span class="text-sm font-bold text-fg">{chip.label}</span>
							<span class="text-sm text-fg-muted">{chip.operator}</span>
							<span class="text-sm font-bold text-fg truncate">{chip.value}</span>
						</div>
						<button type="button" class="inline-flex items-center justify-center shrink-0 bg-transparent border-0 p-0 cursor-pointer text-inherit" aria-label={`${t('label.remove')} ${chip.label}`} data-id={chip.id}><lucide.x class="w-3 h-3" /></button>
					</div>
				}
			</div>
			<button type="button" class={button('zero')} aria-label={t('label.clear-all')} data-hint={t('label.clear-all')} data-id="all"><lucide.x class="w-4 h-4" /></button>
		</div>
		<div hidden={!type} class="border-b border-edge pb-6" data-property={chartKey} style="position:relative;min-height:400px">
			@try {
				<div style="min-height:inherit">
					<div hidden={property.of === one} style="min-height:inherit"><Dots /></div>
					<div hidden={property.of !== one}><PropertyBody view={property.view} title={name} /></div>
				</div>
			} @pending {
				<Dots />
			} @catch {
				<p role="alert">{t('message.error')}</p>
			}
		</div>
		<div class={card} style="min-width:0;width:100%" hidden={!ready}>
			<div style="position:relative;min-height:70px">
				@try {
					<div style="min-height:inherit">
						<div hidden={list.of === listed} style="min-height:inherit"><Dots /></div>
						<div hidden={list.of !== listed} class="property-rows" style={`--wide:${list.grid.wide}`}><Grid grid={list.grid} bare={true} /></div>
					</div>
				} @pending {
					<Dots />
				} @catch {
					<p role="alert">{t('message.error')}</p>
				}
			</div>
		</div>
	</div>
}

function PropertyBody({ view, title }: { view: PropertyView; title: string }) @{
	<div class={view.listed && view.facts.length === 0 ? 'flex flex-col gap-6' : 'flex flex-col gap-4'}>
		<div hidden={view.metrics.length === 0}><MetricsBar metrics={view.metrics} /></div>
		<div class="bg-surface border border-edge rounded-[var(--zen-radius)] overflow-hidden" hidden={view.facts.length === 0}>
			<div class="metrics grid" style="grid-template-columns:repeat(auto-fit, minmax(160px, 1fr))">
				@for (const fact of view.facts; key fact.key) {
					<div class="px-6 py-4 flex flex-col justify-center gap-2 text-sm" style="min-width:0;overflow-wrap:anywhere"><span class="font-bold">{fact.label}</span><span class="font-bold">{fact.text}</span><span class="text-fg-muted" hidden={!fact.hint}>{fact.hint}</span></div>
				}
			</div>
		</div>
		<BarChart chart={view.chart} />
		<div class="grid gap-[var(--zen-gap)] cols p-2 items-start" style="--cols:minmax(0, 1fr);--cols-md:minmax(0, 1fr) minmax(0, 1fr)" hidden={!view.listed}>
			<MetricList rows={view.rows} title={title} metric={t('label.count')} />
			<PieChart slices={view.slices} height="300px" />
		</div>
	</div>
}

/** Narrows one property's page by other properties of the same events or visits. */
function PropertyFilterButton({ source, website, event, scope, rows, onApply }: { source: 'event' | 'session'; website: string; event: string; scope: string; rows: readonly Row[]; onApply: (rows: readonly Row[]) => void }) @{
	let open = state(false);
	const form = filterForm();
	<div>
		<button type="button" class={button('outline')} onClick={() => {
			form.website = website;
			form.rows = rows;
			form.event = event;
			form.scope = scope;
			open = true;
		}}><span class="flex flex-row items-center gap-2"><lucide.listfilter class="w-4 h-4" />{t('label.property-filter')}</span></button>
		<Dialog title={t('label.property-filter')} width="auto" open={open} onChange={(next) => (open = next)}>
			<div class="filter-form flex flex-col gap-6">
				<div style="min-height:400px"><PropertyFilters source={source} shown={open} /></div>
				<div class="flex flex-row justify-between items-center gap-[var(--zen-gap)]">
					<button type="button" class={button()} onClick={() => (form.rows = [])}>{t('label.reset')}</button>
					<div class="flex flex-row gap-[var(--zen-gap)]">
						<button type="button" class={button()} onClick={() => (open = false)}>{t('label.cancel')}</button>
						<button type="button" class={button('primary')} onClick={() => {
							onApply(form.rows.filter((row) => row.values.join('')));
							open = false;
						}}>{t('label.apply')}</button>
					</div>
				</div>
			</div>
		</Dialog>
	</div>
}
