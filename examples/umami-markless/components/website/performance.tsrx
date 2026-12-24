import { computed, state } from '@markless/core';
import type { PerformanceView, VitalChart, VitalRows } from '../../server/pages/performance.ts';
import { countFrom, countTo } from '../../lib/count.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { card } from '../../lib/ui.ts';
import { BarChart } from '../charts/bar-chart.tsrx';
import { Choose } from '../choice.tsrx';
import { Dots } from '../loading.tsrx';
import { TabRow } from '../tabs.tsrx';
import { Controls } from './controls.tsrx';
import { MetricList } from './metric-list.tsrx';

type Percentile = 'p50' | 'p75' | 'p95';
type Panel = PerformanceView['panels'][number];

/** The web vitals: one of them over time, and where it is slowest. */
export function Performance({ view, search }: { view: PerformanceView; search: string }) @{
	let metric = state('lcp');
	let percentile = state<Percentile>('p75');
	const website = computed(() => view.site.id);
	const vitals = computed(() => view.vitals.map((one) => ({ ...one, ...(percentile === 'p50' ? one.readings.p50 : percentile === 'p95' ? one.readings.p95 : one.readings.p75), on: one.key === metric })));
	const shown = computed(async () => (metric === 'lcp' ? view.chart : loadPart('performance-chart', { website, query: search }, { metric })));
	const choose = (event: Event) => {
		const key = (event.target as HTMLElement).closest<HTMLElement>('[data-metric]')?.dataset.metric;
		if (key) metric = key;
	};
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} search={search} />
		<Choose value={percentile} options={view.percentiles} label="Percentile" width="280px" onChange={(next: string) => (percentile = next as Percentile)} />
		<div class="bg-surface border border-edge rounded-[var(--zen-radius)] overflow-hidden">
			<div class="metrics grid" style="grid-template-columns:repeat(auto-fit, minmax(160px, 1fr))" onClick={(event: MouseEvent) => choose(event)} onKeydown={(event: KeyboardEvent) => {
				if (event.key !== 'Enter' && event.key !== ' ') return;
				event.preventDefault();
				choose(event);
			}}>
				@for (const one of vitals; key one.key) {
					<div class="vital px-6 py-4 flex flex-col justify-center gap-2" role="button" tabindex="0" aria-pressed={one.on ? 'true' : 'false'} data-metric={one.key}>
						<span class="text-sm font-bold text-nowrap">{one.label}</span>
						<span class="text-4xl font-bold text-nowrap"><span title={String(one.value)} data-count={one.value} data-kind={one.kind} onBeforeUpdate={countFrom} onAfterUpdate={countTo}>{one.text}</span></span>
						<span class="badge" data-look={one.look}>{one.rating}</span>
					</div>
				}
			</div>
		</div>
		<div class={card}>
			@try {
				<Vital shown={shown} samples={view.samples} />
			} @pending {
				<div style="min-height:480px;position:relative"><Dots /></div>
			} @catch {
				<p role="alert">{t('message.error')}</p>
			}
		</div>
		<div class="panel-pair grid gap-3">
			@for (const panel of view.panels; key panel.key) {
				<VitalPanel panel={panel} metric={metric} percentile={percentile} website={website} search={search} />
			}
		</div>
	</div>
}

function Vital({ shown, samples }: { shown: VitalChart; samples: string }) @{
	<div class="flex flex-col gap-4 p-4">
		<div class="flex flex-row justify-between items-center"><span class="text-sm font-bold">{shown.name}</span><span class="text-sm text-fg-muted">{samples}</span></div>
		<BarChart chart={shown.chart} />
	</div>
}

function VitalPanel({ panel, metric, percentile, website, search }: { panel: Panel; metric: string; percentile: Percentile; website: string; search: string }) @{
	let chosen = state('');
	const tab = computed(() => chosen || panel.first.type);
	const list = computed(async () => (metric === 'lcp' && (!chosen || chosen === panel.first.type) ? panel.first : loadPart('performance-rows', { website, query: search }, { metric, type: chosen || panel.first.type })));
	<div class={card}>
		<h2 class="font-semibold tracking-tight text-2xl">{panel.title}</h2>
		<TabRow items={panel.tabs} value={tab} label={panel.title} onChange={(next: string) => (chosen = next)} />
		<div style="min-height:100px;position:relative">
			@try {
				<VitalList list={list} percentile={percentile} />
			} @pending {
				<Dots />
			} @catch {
				<p role="alert">{t('message.error')}</p>
			}
		</div>
	</div>
}

function VitalList({ list, percentile }: { list: VitalRows; percentile: Percentile }) @{
	const rows = computed(() => (percentile === 'p50' ? list.rows.p50 : percentile === 'p95' ? list.rows.p95 : list.rows.p75));
	<MetricList rows={rows} title="" metric={list.column} shares={false} />
}
