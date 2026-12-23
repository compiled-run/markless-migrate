import { lucide } from '@markless/ui';
import type { CompareView } from '../../server/pages/compare.ts';
import type { MetricRow } from '../../server/metric-rows.ts';
import { go } from '../../lib/address.ts';
import { t } from '../../lib/i18n.ts';
import { card } from '../../lib/ui.ts';
import { BarChart } from '../charts/bar-chart.tsrx';
import { Choose } from '../choice.tsrx';
import { Controls } from './controls.tsrx';
import { MetricList } from './metric-list.tsrx';
import { MetricsBar } from './metrics-bar.tsrx';

/** The range against the one before it: the numbers, the chart with both, and one kind of value side by side. */
export function Compare({ view, search }: { view: CompareView; search: string }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} search={search} compare={true} />
		<MetricsBar metrics={view.metrics} />
		<div class={card} style="min-height:520px"><BarChart chart={view.chart} /></div>
		<div class="compare-choice flex flex-row" style="width:300px"><Choose value={view.kind} options={view.kinds} label={t('label.compare')} width="100%" onChange={(kind: string) => go({ view: kind })} /></div>
		<div class={card} style="min-height:300px">
			<div class="compare-lists grid gap-6" style="height:100%">
				<Period title={t('label.previous')} span={view.before.span} rows={view.before.rows} />
				<div class="border-l border-edge pl-6 flex flex-col gap-6"><Period title={t('label.current')} span={view.now.span} rows={view.now.rows} /></div>
			</div>
		</div>
	</div>
}

function Period({ title, span, rows }: { title: string; span: string; rows: readonly MetricRow[] }) @{
	<div class="flex flex-col gap-6">
		<div class="flex flex-row justify-between items-center">
			<h2 class="font-semibold tracking-tight text-base">{title}</h2>
			<div class="flex flex-row flex-nowrap items-center gap-3"><span class="inline-flex items-center justify-center shrink-0"><lucide.calendar class="w-4 h-4" /></span><span class="text-sm text-nowrap">{span}</span></div>
		</div>
		<div class="grid p-2" style="min-height:400px"><MetricList rows={rows} title="" metric="" /></div>
	</div>
}
