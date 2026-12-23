import { computed, state } from '@markless/core';
import type { ChartView } from '../../server/charts.ts';
import { timeChart } from '../../lib/chart.ts';
import { ChartLegend } from './legend.tsrx';

/** Bars over time with their legend; a press on a bar opens its time where the chart says so. */
export function BarChart({ chart, height = 400 }: { chart: ChartView; height?: number }) @{
	let hidden = state('');
	const series = computed(() => chart.series);
	const name = computed(() => chart.series.map((one) => one.label).join(', '));
	<div class="flex flex-col gap-6">
		<div style={`height:${height}px`}><div style="position:relative;width:100%;height:100%;overflow:hidden"><canvas style="position:absolute;top:0px;left:0px" role="img" aria-label={name} attach={timeChart(chart, hidden)}></canvas></div></div>
		<ChartLegend series={series} hidden={hidden} onChange={(next: string) => (hidden = next)} />
	</div>
}
