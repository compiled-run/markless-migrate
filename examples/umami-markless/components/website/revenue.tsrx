import { computed, state } from '@markless/core';
import type { RevenueView } from '../../server/pages/revenue.ts';
import { go } from '../../lib/address.ts';
import { NO_GRID } from '../../lib/empty.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { setPreference } from '../../lib/preferences.ts';
import { card } from '../../lib/ui.ts';
import { BarChart } from '../charts/bar-chart.tsrx';
import { Choose } from '../choice.tsrx';
import { Grid } from '../grid.tsrx';
import { Dots } from '../loading.tsrx';
import { ListSelect } from '../list-select.tsrx';
import { TabRow } from '../tabs.tsrx';
import { Controls } from './controls.tsrx';
import { MetricList } from './metric-list.tsrx';
import { MetricsBar } from './metrics-bar.tsrx';

const HEAD = 'font-semibold tracking-tight text-2xl';

/** What came in, over time, by where it came from, and from whom. */
export function Revenue({ view, search }: { view: RevenueView; search: string }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} search={search} />
		<ListSelect label={t('label.currency')} value={view.currency} options={view.currencies} width="280px" onChange={(id: string) => setPreference('umami.currency', id)} />
		<MetricsBar metrics={view.metrics} />
		<div class={card}>
			<div class="flex flex-row justify-end"><Choose value={view.mode} options={[{ value: 'period', label: t('label.period') }, { value: 'cumulative', label: t('label.cumulative') }]} name={t('label.revenue')} width="140px" end onChange={(revenueChart: string) => go({ revenueChart })} /></div>
			<BarChart chart={view.chart} />
		</div>
		<div class="panel-pair grid gap-3">
			@for (const panel of view.panels; key panel.key) {
				<RevenuePanel panel={panel} website={view.site.id} search={search} />
			}
		</div>
		<div class={card}>
			<h2 class={HEAD}>{t('label.customers')}</h2>
			<div hidden={!view.customers}><Grid grid={view.customers ?? NO_GRID} /></div>
			<p role="alert" hidden={!!view.customers}>{t('message.error')}</p>
		</div>
	</div>
}

function RevenuePanel({ panel, website, search }: { panel: RevenueView['panels'][number]; website: string; search: string }) @{
	let chosen = state('');
	const tab = computed(() => chosen || panel.tabs[0]!.id);
	const column = computed(() => panel.tabs.find(({ id }) => id === tab)?.column ?? '');
	const other = computed(async () => (chosen && chosen !== panel.tabs[0]!.id ? loadPart('revenue-rows', { website, query: search }, { type: chosen }) : null));
	<div class={card}>
		<h2 class={HEAD}>{panel.title}</h2>
		<TabRow items={panel.tabs} value={tab} label={panel.title} onChange={(next: string) => (chosen = next)} />
		<div class="p-2 grid" style="min-height:400px;align-content:start">
			@try {
				<div><MetricList rows={other?.rows ?? panel.rows} title={column} metric={t('label.revenue')} /></div>
			} @pending {
				<Dots />
			} @catch {
				<p role="alert">{t('message.error')}</p>
			}
		</div>
	</div>
}
