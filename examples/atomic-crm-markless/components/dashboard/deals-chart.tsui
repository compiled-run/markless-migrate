// acrm/dashboard/DealsChart.tsx's chart in the page the server sends, element for element what lib/chart.ts draws: it is there
// with the page, and stays through one drawn again.
import { CHART_HEIGHT, chartShape, fitDealsChart, type DealsChartData } from '../../lib/chart.ts';

// As in lib/chart.ts: a style must be in the file that uses it.
const TICK_TEXT = 'font-family: sans-serif; font-size: 11px; fill: var(--color-muted-foreground);';
const TICK_STYLE = 'stroke: rgb(119, 119, 119); stroke-width: 1;';
const CLEAR = 'stroke: transparent; stroke-width: 1;';

export function DealsChartBox({ chart }: { chart: DealsChartData }) @{
	const c = chartShape(chart.months, chart.width);

	<div class="h-[400px]" attach={fitDealsChart(chart)}><div style="overflow: visible; height: 0px; width: 0px;"><div style="position: relative;"><svg xmlns="http://www.w3.org/2000/svg" width={c.width} height={String(CHART_HEIGHT)} role="img" focusable="false"><rect width={c.width} height={String(CHART_HEIGHT)} fill="transparent" /><g transform="translate(0,30)">
		<g>@for (const m of c.months; key m.key) { <line opacity="1" x1={m.middle} x2={m.middle} y1="0" y2={c.innerHeight} stroke="#dddddd" stroke-width="1" /> }</g>
		<g transform="translate(0,0)">@for (const m of c.months; key m.key) { <g transform={m.at} style="opacity: 1;"><line x1="0" x2="0" y1="0" y2="0" style={TICK_STYLE} /><text dominant-baseline="alphabetic" text-anchor="middle" transform="translate(0,-12) rotate(0)" style={TICK_TEXT}>{m.name}</text></g> }<line x1="0" x2={c.innerWidth} y1="0" y2="0" style={CLEAR} /></g>
		<g transform={c.toRight}>@for (const v of c.values; key v.key) { <g transform={v.at} style="opacity: 1;"><line x1="0" x2="5" y1="0" y2="0" style={TICK_STYLE} /><text dominant-baseline="central" text-anchor="start" transform="translate(10,0) rotate(0)" style={TICK_TEXT}>{v.text}</text></g> }<line x1="0" x2="0" y1="0" y2={c.innerHeight} style={CLEAR} /></g>
		<g transform={c.toBottom}>@for (const m of c.months; key m.key) { <g transform={m.at} style="opacity: 1;"><line x1="0" x2="0" y1="0" y2="0" style={TICK_STYLE} /><text dominant-baseline="text-before-edge" text-anchor="middle" transform="translate(0,12) rotate(0)" style={TICK_TEXT}>{m.name}</text></g> }<line x1="0" x2={c.innerWidth} y1="0" y2="0" style={CLEAR} /></g>
		@for (const b of c.bars; key b.id) { <g transform={b.at}><rect width={c.bandwidth} height={b.height} rx="0" ry="0" fill={b.fill} stroke-width="0" stroke={b.fill} focusable="false" data-testid={b.id} /></g> }
		<g transform={c.toZero}><line x1="0" x2={c.innerWidth} y1="0" y2="0" stroke="#000000" stroke-width="1" style="stroke-opacity: 0;" /><text transform="translate(14, -14) rotate(-90)" text-anchor="start" dominant-baseline="central" style="fill: rgb(46, 188, 166);">{chart.won}</text></g>
		<g transform={c.toZero}><line x1="0" x2={c.innerWidth} y1="0" y2="0" stroke="#000000" stroke-width="1" style="stroke: rgb(244, 117, 96); stroke-width: 1;" /><text transform="translate(14, 14) rotate(-90)" text-anchor="end" dominant-baseline="central" style="fill: rgb(226, 92, 59);">{chart.lost}</text></g>
	</g></svg></div></div></div>
}
