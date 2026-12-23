// chart.js's ring on a canvas of the page. Settings are the original's (Chart.tsx, PieChart.tsx).
import { ArcElement, Chart, DoughnutController, Tooltip } from 'chart.js';
import type { Slice } from '../server/slices.ts';
import { moveTip, showTip } from './tip.ts';

Chart.register(ArcElement, DoughnutController, Tooltip);

/** `attach={pieChart(slices, hidden)}`; `hidden` holds the places of the slices taken out. */
export const pieChart = (first: readonly Slice[], firstHidden: string) => (canvas: HTMLCanvasElement) => {
	let slices = first;
	let pointer = { x: -1000, y: -1000 };
	const data = () => ({
		labels: slices.map(({ label }) => label),
		datasets: [
			{
				data: slices.map(({ count }) => count),
				backgroundColor: slices.map(({ color }) => color),
				borderWidth: 0,
			},
		],
	});
	const chart = new Chart(canvas, {
		type: 'doughnut',
		data: data(),
		options: {
			responsive: true,
			maintainAspectRatio: false,
			animation: { duration: 300 },
			transitions: { resize: { animation: { duration: 0 } }, active: { animation: { duration: 0 } } },
			plugins: {
				tooltip: {
					enabled: false,
					intersect: true,
					external: ({ tooltip }) => {
						const slice = tooltip.opacity ? slices[tooltip.dataPoints?.[0]?.dataIndex ?? -1] : undefined;
						showTip(slice ? { text: `${slice.label}: ${slice.count}`, color: slice.color } : null, pointer);
					},
				},
			},
		},
	});
	const hide = (hidden: string) => {
		const off = hidden.split(' ');
		slices.forEach((_, i) => {
			if (chart.getDataVisibility(i) === off.includes(String(i))) chart.toggleDataVisibility(i);
		});
	};
	hide(firstHidden);
	const follow = (event: PointerEvent) => moveTip((pointer = { x: event.clientX, y: event.clientY }));
	canvas.addEventListener('pointermove', follow, { capture: true });
	return {
		update(next: readonly Slice[], hidden: string) {
			slices = next;
			showTip(null);
			chart.data = data();
			hide(hidden);
			chart.update();
		},
		cleanup() {
			showTip(null);
			chart.destroy();
		},
	};
};
