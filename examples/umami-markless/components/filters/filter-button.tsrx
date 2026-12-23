import { computed, state } from '@markless/core';
import { checkbox, lucide, tabs } from '@markless/ui';
import type { FiltersView } from '../../server/filters.ts';
import { go } from '../../lib/address.ts';
import { fieldParams, propertyParams, type Row } from '../../lib/fields.ts';
import { t } from '../../lib/i18n.ts';
import { loadOffers } from '../../lib/offers.ts';
import { button, checkBox, tab } from '../../lib/ui.ts';
import { Dialog } from '../dialog.tsrx';
import { Dots } from '../loading.tsrx';
import { FieldFilters, PropertyFilters } from './field-filters.tsrx';

const PANEL = 'outline-none filter-panel';

/** Opens the form that narrows the page. `fields` names the fields it leaves out; `only` drops all but the fields. */
export function FilterButton({ filters, websiteId, without, bounce, events, only }: { filters: FiltersView; websiteId: string; without: string; bounce: boolean; events: boolean; only: boolean }) @{
	// Named again here: a prop its parent works out in the markup reaches content an @if draws later as undefined (log 20)
	const left = computed(() => without);
	const canExclude = computed(() => bounce);
	const withEvents = computed(() => events);
	const fieldsOnly = computed(() => only);
	let open = state(false);
	<div>
		<button type="button" class={button('outline')} onClick={() => (open = true)}><span class="flex flex-row items-center gap-2"><lucide.listfilter class="w-4 h-4" />{t('label.filter')}</span></button>
		<Dialog title={t('label.filter')} width="auto" open={open} onChange={(next) => (open = next)}>
			@if (open) {
				<FilterForm filters={filters} websiteId={websiteId} without={left} bounce={canExclude} events={withEvents} only={fieldsOnly} onClose={() => (open = false)} />
			}
		</Dialog>
	</div>
}

function FilterForm({ filters, websiteId, without, bounce, events, only, onClose }: { filters: FiltersView; websiteId: string; without: string; bounce: boolean; events: boolean; only: boolean; onClose: () => void }) @{
	let rows = state<readonly Row[]>(filters.rows);
	let eventRows = state<readonly Row[]>(filters.eventRows);
	let sessionRows = state<readonly Row[]>(filters.sessionRows);
	let segment = state(filters.segment);
	let cohort = state(filters.cohort);
	let match = state(filters.match);
	let excluded = state(filters.excludeBounce);
	const reset = () => {
		rows = [];
		eventRows = [];
		sessionRows = [];
		segment = '';
		cohort = '';
		match = 'all';
	};
	const apply = () => {
		const cleared = Object.fromEntries([...new URLSearchParams(location.search).keys()].filter((key) => /^[es]pf\d+$/.test(key) || filters.keys.split(' ').includes(key)).map((key) => [key, undefined]));
		go({ ...cleared, ...fieldParams(rows), ...propertyParams('epf', eventRows), ...propertyParams('spf', sessionRows), segment, cohort, match: match === 'all' ? undefined : match, excludeBounce: excluded ? 'true' : undefined });
		onClose();
	};
	<div class="filter-form flex flex-col gap-6">
		<div class="absolute flex flex-row" style="top:30px;right:30px" hidden={!bounce}>
			<checkbox.root checked={excluded} onChange={(next: boolean | 'mixed') => (excluded = next === true)} class="flex items-center gap-3 text-sm">
				<checkbox.trigger class={checkBox}><checkbox.indicator><lucide.check class="size-3.5" /></checkbox.indicator></checkbox.trigger>
				<checkbox.label class="cursor-pointer font-normal">{t('label.exclude-bounce')}</checkbox.label>
			</checkbox.root>
		</div>
		<tabs.root value="fields" class="relative w-full gap-6 flex flex-col" style="flex:1;min-height:0px;overflow:hidden">
			<tabs.list class="tab-line relative flex items-center gap-6 border-b border-edge thin-scroll" style="overflow-x:auto;flex-shrink:0" aria-label={t('label.filter')}>
				<tabs.trigger value="fields" class={tab}>{t('label.fields')}</tabs.trigger>
				@if (!only) {
					<tabs.trigger value="segments" class={tab}>{t('label.segments')}</tabs.trigger>
				}
				@if (!only) {
					<tabs.trigger value="cohorts" class={tab}>{t('label.cohorts')}</tabs.trigger>
				}
				@if (!only && events) {
					<tabs.trigger value="event-properties" class={tab}>{t('label.event-properties')}</tabs.trigger>
				}
				@if (!only) {
					<tabs.trigger value="session-data" class={tab}>{t('label.session-data')}</tabs.trigger>
				}
			</tabs.list>
			<tabs.content value="fields" class={PANEL}>
				<FieldFilters rows={rows} match={match} without={without} websiteId={websiteId} onChange={(next: readonly Row[]) => (rows = next)} onMatch={(next: string) => (match = next)} />
			</tabs.content>
			@if (!only) {
				<tabs.content value="segments" class={PANEL}><SavedList kind="segment" chosen={segment} websiteId={websiteId} onChoose={(id: string) => {
					segment = id;
					cohort = '';
				}} /></tabs.content>
			}
			@if (!only) {
				<tabs.content value="cohorts" class={PANEL}><SavedList kind="cohort" chosen={cohort} websiteId={websiteId} onChoose={(id: string) => {
					cohort = id;
					segment = '';
				}} /></tabs.content>
			}
			@if (!only && events) {
				<tabs.content value="event-properties" class={PANEL}><PropertyFilters rows={eventRows} source="event" websiteId={websiteId} onChange={(next: readonly Row[]) => (eventRows = next)} /></tabs.content>
			}
			@if (!only) {
				<tabs.content value="session-data" class={PANEL}><PropertyFilters rows={sessionRows} source="session" websiteId={websiteId} onChange={(next: readonly Row[]) => (sessionRows = next)} /></tabs.content>
			}
		</tabs.root>
		<div class="flex flex-row justify-between items-center gap-[var(--zen-gap)]">
			<button type="button" class={button()} onClick={reset}>{t('label.reset')}</button>
			<div class="flex flex-row justify-end items-center gap-[var(--zen-gap)]">
				<button type="button" class={button()} onClick={() => onClose()}>{t('label.cancel')}</button>
				<button type="button" class={button('primary')} onClick={apply}>{t('label.apply')}</button>
			</div>
		</div>
	</div>
}

/** The site's saved segments or cohorts; one of them can stand in for a whole set of filters. */
function SavedList({ kind, chosen, websiteId, onChoose }: { kind: 'segment' | 'cohort'; chosen: string; websiteId: string; onChoose: (id: string) => void }) @{
	const saved = computed(async ({ signal }) => loadOffers({ website: websiteId, of: kind }, signal));
	const items = computed(() => saved.map((one) => ({ ...one, on: one.value === chosen })));
	<div style="min-height:120px;position:relative">
		@try {
			<div role="listbox" aria-label={t(`label.${kind}s`)} class="grid gap-1">
				@for (const one of items; key one.value) {
					<button type="button" role="option" aria-selected={one.on ? 'true' : 'false'} class="pick flex items-center justify-between gap-3 text-sm py-2 px-3 cursor-pointer outline-none rounded text-fg hover:bg-interactive focus-visible:bg-interactive bg-transparent border-0 text-start" onClick={() => onChoose(one.value)}>
						<span class="flex flex-row items-center gap-2">
							@if (kind === 'segment') {
								<lucide.chartpie class="w-4 h-4" />
							} @else {
								<lucide.userplus class="w-4 h-4" />
							}
							{one.text}
						</span>
						<span class="pick-mark"><lucide.check class="w-4 h-4" /></span>
					</button>
				} @empty {
					<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px">{t('message.no-data-available')}</div>
				}
			</div>
		} @pending {
			<Dots />
		} @catch {
			<p role="alert" class="text-sm p-2">{t('message.error')}</p>
		}
	</div>
}
