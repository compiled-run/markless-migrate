import { computed, state } from '@markless/core';
import type { AttributionPart, AttributionView } from '../../server/pages/attribution.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { card } from '../../lib/ui.ts';
import { Choose } from '../choice.tsrx';
import { Dots } from '../loading.tsrx';
import { Combo } from '../combo.tsrx';
import { Controls } from './controls.tsrx';
import { MetricList } from './metric-list.tsrx';
import { MetricsBar } from './metrics-bar.tsrx';

const NONE: AttributionPart = { metrics: [], sources: [], utm: [] };

/** What brought the visitors who reached a page or an event: the first thing they came by, or the last. */
export function Attribution({ view, search }: { view: AttributionView; search: string }) @{
	let model = state('first-click');
	let type = state('path');
	let step = state('');
	const website = computed(() => view.site.id);
	const part = computed(async () => (step ? loadPart('attribution', { website, query: search }, { model, type, step }) : NONE));
	<div class="flex flex-col gap-6">
		<Controls controls={view.controls} search={search} />
		<div class="three-columns grid gap-[var(--zen-gap)]">
			<Choose value={model} options={[{ value: 'first-click', label: t('label.first-click') }, { value: 'last-click', label: t('label.last-click') }]} label={t('label.model')} width="100%" onChange={(next: string) => (model = next)} />
			<Choose value={type} options={[{ value: 'path', label: t('message.viewed-page') }, { value: 'event', label: t('message.triggered-event') }]} label={t('label.type')} width="100%" onChange={(next: string) => {
				type = next;
				step = '';
			}} />
			<Combo label={t('label.conversion-step')} placeholder="Select an item" of="value" type={type} value={step} onChange={(next: string) => (step = next)} />
		</div>
		<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={step !== ''}>{t('message.no-data-available')}</div>
		<div hidden={step === ''} style="min-height:300px">
			@try {
				<Found part={part} />
			} @pending {
				<Dots />
			} @catch {
				<p role="alert">{t('message.error')}</p>
			}
		</div>
	</div>
}

function Found({ part }: { part: AttributionPart }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<MetricsBar metrics={part.metrics} />
		<div class="flex flex-row justify-between items-center" style="height:60px"><h2 class="font-semibold tracking-tight text-2xl">{t('label.sources')}</h2></div>
		<div class="two-columns grid gap-[var(--zen-gap)]">
			@for (const one of part.sources; key one.key) {
				<div class={card}><MetricList rows={one.rows} title={one.title} metric={t('label.visitors')} /></div>
			}
		</div>
		<div class="flex flex-row justify-between items-center" style="height:60px"><h2 class="font-semibold tracking-tight text-2xl">UTM</h2></div>
		<div class="two-columns grid gap-[var(--zen-gap)]">
			@for (const one of part.utm; key one.key) {
				<div class={card}><MetricList rows={one.rows} title={one.title} metric={t('label.visitors')} /></div>
			}
		</div>
	</div>
}
