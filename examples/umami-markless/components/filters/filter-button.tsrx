import { computed, state } from '@markless/core';
import { checkbox, lucide, tabs } from '@markless/ui';
import type { FiltersView } from '../../server/filters.ts';
import { go } from '../../lib/address.ts';
import { fieldParams, formOver, propertyParams } from '../../lib/fields.ts';
import { filterForm } from '../../lib/filter-form.tsrx';
import { t } from '../../lib/i18n.ts';
import { loadOffers } from '../../lib/offers.ts';
import { button, checkBox, tab } from '../../lib/ui.ts';
import { Dialog } from '../dialog.tsrx';
import { Dots } from '../loading.tsrx';
import { FieldFilters, PropertyFilters } from './field-filters.tsrx';

const PANEL = 'outline-none filter-panel';

/** Opens the form that narrows the page. What it offers follows from the page's address. */
export function FilterButton({ filters, websiteId }: { filters: FiltersView; websiteId: string }) @{
	let open = state(false);
	const form = filterForm();
	const show = () => {
		const over = formOver(location.pathname);
		form.website = websiteId;
		form.tab = 'fields';
		form.rows = filters.rows;
		form.match = filters.match;
		form.segment = filters.segment;
		form.cohort = filters.cohort;
		form.excluded = filters.excludeBounce;
		form.without = over.without;
		form.bounce = over.bounce;
		form.events = over.events;
		form.only = over.only;
		form.event = '';
		form.scope = '';
		open = true;
	};
	const apply = () => {
		const cleared = Object.fromEntries([...new URLSearchParams(location.search).keys()].filter((key) => /^[es]pf\d+$/.test(key) || filters.keys.split(' ').includes(key)).map((key) => [key, undefined]));
		go({ ...cleared, ...fieldParams(form.rows), ...propertyParams('event', form.rows), ...propertyParams('session', form.rows), segment: form.segment, cohort: form.cohort, match: form.match === 'all' ? undefined : form.match, excludeBounce: form.excluded ? 'true' : undefined });
		open = false;
	};
	// Always there, not in an @if: async values in what an @if draws are not found the second time it opens (log 21)
	<div>
		<button type="button" class={button('outline')} onClick={show}><span class="flex flex-row items-center gap-2"><lucide.listfilter class="w-4 h-4" />{t('label.filter')}</span></button>
		<Dialog title={t('label.filter')} width="auto" open={open} onChange={(next) => (open = next)}>
			<FilterForm onApply={apply} onClose={() => (open = false)} />
		</Dialog>
	</div>
}

function FilterForm({ onApply, onClose }: { onApply: () => void; onClose: () => void }) @{
	const form = filterForm();
	const onEvents = computed(() => form.tab === 'event-properties');
	const onSessions = computed(() => form.tab === 'session-data');
	<div class="filter-form flex flex-col gap-6">
		<div class="absolute flex flex-row" style="top:30px;right:30px" hidden={!form.bounce}>
			<checkbox.root checked={form.excluded} onChange={(next: boolean | 'mixed') => (form.excluded = next === true)} class="flex items-center gap-3 text-sm">
				<checkbox.trigger class={checkBox}><checkbox.indicator><lucide.check class="size-3.5" /></checkbox.indicator></checkbox.trigger>
				<checkbox.label class="cursor-pointer font-normal">{t('label.exclude-bounce')}</checkbox.label>
			</checkbox.root>
		</div>
		<tabs.root value={form.tab} onChange={(next: string) => (form.tab = next)} class="relative w-full gap-6 flex flex-col" style="flex:1;min-height:0px;overflow:hidden">
			<tabs.list class="tab-line relative flex items-center gap-6 border-b border-edge thin-scroll" style="overflow-x:auto;flex-shrink:0" aria-label={t('label.filter')}>
				<tabs.trigger value="fields" class={tab}>{t('label.fields')}</tabs.trigger>
				<tabs.trigger value="segments" class={tab} hidden={form.only}>{t('label.segments')}</tabs.trigger>
				<tabs.trigger value="cohorts" class={tab} hidden={form.only}>{t('label.cohorts')}</tabs.trigger>
				<tabs.trigger value="event-properties" class={tab} hidden={form.only || !form.events}>{t('label.event-properties')}</tabs.trigger>
				<tabs.trigger value="session-data" class={tab} hidden={form.only}>{t('label.session-data')}</tabs.trigger>
			</tabs.list>
			<tabs.content value="fields" class={PANEL}><FieldFilters /></tabs.content>
			<tabs.content value="segments" class={PANEL}><SavedList kind="segment" /></tabs.content>
			<tabs.content value="cohorts" class={PANEL}><SavedList kind="cohort" /></tabs.content>
			<tabs.content value="event-properties" class={PANEL}><PropertyFilters source="event" shown={onEvents} /></tabs.content>
			<tabs.content value="session-data" class={PANEL}><PropertyFilters source="session" shown={onSessions} /></tabs.content>
		</tabs.root>
		<div class="filter-foot flex flex-row justify-between items-center gap-[var(--zen-gap)]">
			<button type="button" class={button()} onClick={() => {
				form.rows = [];
				form.segment = '';
				form.cohort = '';
				form.match = 'all';
			}}>{t('label.reset')}</button>
			<div class="flex flex-row justify-end items-center gap-[var(--zen-gap)]">
				<button type="button" class={button()} onClick={() => onClose()}>{t('label.cancel')}</button>
				<button type="button" class={button('primary')} onClick={() => onApply()}>{t('label.apply')}</button>
			</div>
		</div>
	</div>
}

/** The site's saved segments or cohorts; one of them can stand in for a whole set of filters. */
function SavedList({ kind }: { kind: 'segment' | 'cohort' }) @{
	const form = filterForm();
	const saved = computed(async ({ signal }) => (form.website && form.tab === `${kind}s` ? loadOffers({ website: form.website, of: kind }, signal) : null));
	const isEmpty = computed(() => saved?.length === 0);
	const chosen = computed(() => (kind === 'segment' ? form.segment : form.cohort));
	const items = computed(() => (saved ?? []).map((one) => ({ ...one, on: one.value === chosen })));
	<div style="min-height:120px;position:relative">
		@try {
			<div role="listbox" aria-label={t(`label.${kind}s`)} class="grid gap-1">
				@for (const one of items; key one.value) {
					<button type="button" role="option" aria-selected={one.on ? 'true' : 'false'} class="pick flex items-center justify-between gap-3 text-sm py-2 px-3 cursor-pointer outline-none rounded text-fg hover:bg-interactive focus-visible:bg-interactive bg-transparent border-0 text-start" onClick={() => {
						form.segment = kind === 'segment' ? one.value : '';
						form.cohort = kind === 'cohort' ? one.value : '';
					}}>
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
				}
				<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={!isEmpty}>{t('message.no-data-available')}</div>
			</div>
		} @pending {
			<Dots />
		} @catch {
			<p role="alert" class="text-sm p-2">{t('message.error')}</p>
		}
	</div>
}
