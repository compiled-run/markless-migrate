// chart.js on a canvas of the page, as its own documentation has it: made when the canvas arrives, given new data when
// the numbers change, destroyed when the canvas goes. Settings are the original's (Chart.tsx, BarChart.tsx).
import {
	BarController,
	BarElement,
	Chart,
	LinearScale,
	LineController,
	LineElement,
	PointElement,
	Filler,
	TimeSeriesScale,
	Tooltip,
	type ChartConfiguration,
	type Plugin,
} from 'chart.js';
import 'chartjs-adapter-date-fns';
import type { ChartView, Series } from '../server/charts.ts';
import { go } from './address.ts';
import { longNumber } from './numbers.ts';
import { moveTip, showTip } from './tip.ts';

Chart.register(
	Filler,
	BarController,
	BarElement,
	LineController,
	LineElement,
	PointElement,
	LinearScale,
	TimeSeriesScale,
	Tooltip,
);
Chart.defaults.font.family = 'Inter';

const BLUE = (alpha: number) => `rgba(38, 128, 235, ${alpha})`;
const LOOKS: Readonly<Record<string, object>> = {
	visitors: {
		type: 'bar',
		order: 3,
		backgroundColor: BLUE(0.6),
		borderColor: BLUE(0.9),
		hoverBackgroundColor: BLUE(0.9),
		hoverBorderColor: BLUE(1),
	},
	views: {
		type: 'bar',
		order: 4,
		backgroundColor: BLUE(0.4),
		borderColor: BLUE(0.7),
		hoverBackgroundColor: BLUE(0.7),
		hoverBorderColor: BLUE(1),
	},
	oldViews: { type: 'line', order: 1, borderWidth: 2, backgroundColor: '#8601B0', borderColor: '#8601B0' },
	oldVisitors: { type: 'line', order: 2, borderWidth: 2, backgroundColor: '#f15bb5', borderColor: '#f15bb5' },
};
/** The area under a line, paler towards the bottom. */
const fade =
	(color: string) =>
	({ chart: { ctx, chartArea } }: { chart: Chart }) => {
		if (!chartArea) return `rgba(${color}, 0.18)`;
		const paint = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
		paint.addColorStop(0, `rgba(${color}, 0.22)`);
		paint.addColorStop(1, `rgba(${color}, 0.02)`);
		return paint;
	};
const AXIS: Readonly<Record<string, (value: number) => string>> = {
	percent: (value) => `${Math.round(value)}%`,
	score: (value) => value.toFixed(2),
	time: (value) => (value >= 1000 ? `${(value / 1000).toFixed(2)} s` : `${Math.round(value)} ms`),
};
/** A series of its own colour, as every chart but the traffic's has them. */
const lookOf = ({ kind, color, drawn }: Series): object =>
	drawn === 'solid'
		? { backgroundColor: `rgb(${color})`, borderColor: `rgb(${color})` }
		: drawn === 'area'
			? {
					type: 'line',
					borderColor: `rgba(${color}, 0.95)`,
					backgroundColor: fade(color!),
					borderWidth: 2,
					fill: true,
					tension: 0.25,
					pointRadius: 2,
				}
			: drawn
				? {
						type: 'line',
						borderColor: `rgba(${color}, 0.8)`,
						backgroundColor: `rgba(${color}, 0.1)`,
						borderWidth: 2,
						fill: false,
						tension: 0.3,
						pointRadius: 2,
					}
				: color
					? { backgroundColor: `rgba(${color}, 0.6)`, borderColor: `rgba(${color}, 0.7)` }
					: { barPercentage: 0.9, categoryPercentage: 0.9, ...LOOKS[kind] };
const colors = () =>
	document.documentElement.dataset.theme === 'dark'
		? { text: '#7b7b7b', line: '#3a3a3a' }
		: { text: '#838383', line: '#d9d9d9' };

export type Marker = { readonly x: number; readonly y: number; readonly at: number };

/** `attach={timeChart(chart, hidden)}`; a `markers` event says where the days with notes stand after each layout. */
export const timeChart = (first: ChartView, firstHidden: string) => (canvas: HTMLCanvasElement) => {
	const onOpen = (range: string) => go({ date: range, offset: undefined, unit: undefined });
	let told = '[]';
	const tell = (markers: readonly Marker[]) => {
		const text = JSON.stringify(markers);
		if (text !== told) canvas.dispatchEvent(new CustomEvent('markers', { detail: markers }));
		told = text;
	};
	let view = first;
	let hidden = firstHidden;
	let touched = -1;
	const data = () => ({
		datasets: view.series.map((series) => ({
			label: series.label,
			data: series.values.map((y, i) => ({ x: +new Date(view.times[i]!), y })),
			borderWidth: 1,
			hidden: hidden.split(' ').includes(series.kind),
			...lookOf(series),
		})),
	});
	const scales = (): any => {
		const { text, line } = colors();
		const names = new Map(view.times.map((time, i) => [+new Date(time), view.labels[i]!]));
		return {
			x: {
				type: 'timeseries',
				stacked: true,
				min: +new Date(view.times[0]!),
				max: +new Date(view.times.at(-1)!),
				offset: true,
				time: { unit: view.unit },
				grid: { display: false },
				border: { color: line },
				ticks: {
					color: text,
					autoSkip: false,
					maxRotation: 0,
					callback: (_: unknown, i: number, all: { value: number }[]) => names.get(all[i]!.value) ?? '',
				},
			},
			y: {
				type: 'linear',
				min: 0,
				beginAtZero: true,
				stacked: view.stacked,
				grid: { color: line },
				border: { color: line },
				ticks: {
					color: text,
					callback: (value: number) =>
						view.axis ? AXIS[view.axis]!(value) : value > 1000 ? longNumber(value) : value,
				},
			},
		};
	};
	const markers: Plugin = {
		id: 'markers',
		afterLayout(chart) {
			const { left, right, bottom } = chart.chartArea;
			const at = [...new Set(view.marks.map((mark) => mark.at))];
			tell(
				at.flatMap((i) => {
					const x = Math.round(chart.scales.x!.getPixelForValue(+new Date(view.times[i]!)));
					return x >= left && x <= right ? [{ at: i, x, y: bottom }] : [];
				}),
			);
		},
	};
	const chart = new Chart(canvas, {
		type: 'bar',
		data: data() as never,
		plugins: [markers],
		options: {
			responsive: true,
			maintainAspectRatio: false,
			animation: { duration: 300 },
			transitions: { resize: { animation: { duration: 0 } }, active: { animation: { duration: 0 } } },
			scales: scales(),
			onHover: (event, found) => {
				const canvas = event.native?.target;
				if (canvas instanceof HTMLElement)
					canvas.style.cursor = found.length && view.opens.length ? 'pointer' : 'default';
			},
			onClick: (event, found) => {
				const at = found[0]?.index ?? -1;
				// A finger's first tap shows the numbers, its second opens the bar
				const finger =
					(event.native as PointerEvent | null)?.pointerType === 'touch' ||
					matchMedia('(hover: none)').matches;
				if (finger && touched !== at) touched = at;
				else if (view.opens[at]) {
					touched = -1;
					onOpen(view.opens[at]);
				}
			},
			plugins: {
				tooltip: {
					enabled: false,
					intersect: true,
					external: ({ tooltip }) => {
						const point = tooltip.opacity ? tooltip.dataPoints?.[0] : undefined;
						const series = point && view.series[point.datasetIndex];
						showTip(
							series
								? {
										title: series.titles[point.dataIndex],
										text:
											series.tips?.[point.dataIndex] ??
											`${longNumber(series.values[point.dataIndex] ?? 0)} ${series.label}`,
										color: String(tooltip.labelColors[0]?.borderColor ?? ''),
									}
								: null,
							pointer,
						);
					},
				},
			},
		},
	} as ChartConfiguration);
	let pointer = { x: -1000, y: -1000 };
	const follow = (event: PointerEvent) => moveTip((pointer = { x: event.clientX, y: event.clientY }));
	const redraw = () => {
		chart.options.scales = scales();
		chart.update();
	};
	canvas.addEventListener('pointermove', follow, { capture: true });
	document.addEventListener('umami:theme', redraw);
	return {
		update(next: ChartView, nextHidden: string) {
			// Bars that only move along with the minute do not slide
			const moved = next.unit === 'minute' && next.times[0] !== view.times[0];
			view = next;
			hidden = nextHidden;
			showTip(null);
			chart.data = data() as never;
			chart.options.scales = scales();
			chart.update(moved ? 'none' : undefined);
		},
		cleanup() {
			document.removeEventListener('umami:theme', redraw);
			showTip(null);
			chart.destroy();
		},
	};
};
