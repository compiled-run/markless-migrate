// The dashboard's deals chart as @nivo/bar's ResponsiveBar draws it (acrm/dashboard/DealsChart.tsx): the same SVG,
// element for element, from the same d3 scales (a rounded band scale with padding 0.3, a linear scale over
// [min * 1.2, max * 1.2] made nice, 8 ticks), sized to its container. Drawn in the browser, as nivo draws it.
export interface ChartMonth {
	readonly date: string;
	readonly won: number;
	readonly pending: number;
	readonly lost: number;
}

import { wall } from './zone.ts';

const MARGIN = { top: 30, right: 50, bottom: 30, left: 0 };
const COLORS = { won: '#61cdbb', pending: '#97e3d5', lost: '#e25c3b' } as const;
const TEXT = 'font-family: sans-serif; font-size: 11px; fill: var(--color-muted-foreground);';
const TICK_LINE = 'stroke: rgb(119, 119, 119); stroke-width: 1;';

// d3-array's tickIncrement / ticks.
const e10 = Math.sqrt(50);
const e5 = Math.sqrt(10);
const e2 = Math.sqrt(2);
function tickSpec(start: number, stop: number, count: number): [number, number, number] {
	const step = (stop - start) / Math.max(0, count);
	const power = Math.floor(Math.log10(step));
	const error = step / 10 ** power;
	const factor = error >= e10 ? 10 : error >= e5 ? 5 : error >= e2 ? 2 : 1;
	let i1: number;
	let i2: number;
	let inc: number;
	if (power < 0) {
		inc = 10 ** -power / factor;
		i1 = Math.round(start * inc);
		i2 = Math.round(stop * inc);
		if (i1 / inc < start) ++i1;
		if (i2 / inc > stop) --i2;
		inc = -inc;
	} else {
		inc = 10 ** power * factor;
		i1 = Math.round(start / inc);
		i2 = Math.round(stop / inc);
		if (i1 * inc < start) ++i1;
		if (i2 * inc > stop) --i2;
	}
	if (i2 < i1 && 0.5 <= count && count < 2) return tickSpec(start, stop, count * 2);
	return [i1, i2, inc];
}
function tickIncrement(start: number, stop: number, count: number): number {
	return tickSpec(+start, +stop, +count)[2];
}
function ticks(start: number, stop: number, count: number): number[] {
	if (!(count > 0)) return [];
	if (start === stop) return [start];
	const reverse = stop < start;
	const [i1, i2, inc] = reverse ? tickSpec(stop, start, count) : tickSpec(start, stop, count);
	if (!(i2 >= i1)) return [];
	const n = i2 - i1 + 1;
	const out = new Array<number>(n);
	if (reverse) {
		if (inc < 0) for (let i = 0; i < n; ++i) out[i] = (i2 - i) / -inc;
		else for (let i = 0; i < n; ++i) out[i] = (i2 - i) * inc;
	} else if (inc < 0) for (let i = 0; i < n; ++i) out[i] = (i1 + i) / -inc;
	else for (let i = 0; i < n; ++i) out[i] = (i1 + i) * inc;
	return out;
}
// d3-scale's linear nice().
function nice(d0: number, d1: number, count = 10): [number, number] {
	let start = d0;
	let stop = d1;
	let prestep: number | undefined;
	let step: number;
	let maxIter = 10;
	if (stop < start) [start, stop] = [stop, start];
	while (maxIter-- > 0) {
		step = tickIncrement(start, stop, count);
		if (step === prestep) return [start, stop];
		if (step > 0) {
			start = Math.floor(start / step) * step;
			stop = Math.ceil(stop / step) * step;
		} else if (step < 0) {
			start = Math.ceil(start * step) / step;
			stop = Math.floor(stop * step) / step;
		} else break;
		prestep = step;
	}
	return [start, stop];
}

/** The chart's SVG for a container `width` px wide (nivo's ResponsiveBar measures it). */
export function dealsChartSvg(months: readonly ChartMonth[], width: number, labels: { won: string; lost: string }): string {
	// nivo indexes by the month's name alone: of two months with one name it draws the first.
	const shown = months.filter((m, i) => months.findIndex((o) => o.date === m.date) === i);
	const height = 400;
	const innerWidth = width - MARGIN.left - MARGIN.right;
	const innerHeight = height - MARGIN.top - MARGIN.bottom;
	const n = shown.length;
	// d3 scaleBand().range([0, innerWidth]).round(true).padding(0.3)
	const paddingInner = 0.3;
	const paddingOuter = 0.3;
	let step = innerWidth / Math.max(1, n - paddingInner + paddingOuter * 2);
	step = Math.floor(step);
	let start = (innerWidth - step * (n - paddingInner)) * 0.5;
	start = Math.round(start);
	const bandwidth = Math.round(step * (1 - paddingInner));
	const x = (i: number) => start + step * i;
	const range = months.reduce((acc, m) => ({ min: Math.min(acc.min, m.lost), max: Math.max(acc.max, m.won + m.pending) }), { min: 0, max: 0 });
	const [d0, d1] = nice(range.min * 1.2, range.max * 1.2);
	const y = (v: number) => {
		const t = (v - d0) / (d1 - d0);
		return innerHeight * (1 - t) + 0 * t;
	};
	const parts: string[] = [];
	parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" role="img" focusable="false"><rect width="${width}" height="${height}" fill="transparent"></rect><g transform="translate(${MARGIN.left},${MARGIN.top})">`);
	// Grid on X: one line at each band's middle.
	parts.push('<g>');
	for (let i = 0; i < n; i++) {
		const cx = x(i) + bandwidth / 2;
		parts.push(`<line opacity="1" x1="${cx}" x2="${cx}" y1="0" y2="${innerHeight}" stroke="#dddddd" stroke-width="1"></line>`);
	}
	parts.push('</g>');
	const monthTicks = (dy: number, baseline: string) => {
		for (let i = 0; i < n; i++) {
			const cx = x(i) + bandwidth / 2;
			parts.push(`<g transform="translate(${cx},0)" style="opacity: 1;"><line x1="0" x2="0" y1="0" y2="0" style="${TICK_LINE}"></line><text dominant-baseline="${baseline}" text-anchor="middle" transform="translate(0,${dy}) rotate(0)" style="${TEXT}">${shown[i]!.date}</text></g>`);
		}
		parts.push(`<line x1="0" x2="${innerWidth}" y1="0" y2="0" style="stroke: transparent; stroke-width: 1;"></line>`);
	};
	// Top axis.
	parts.push('<g transform="translate(0,0)">');
	monthTicks(-12, 'alphabetic');
	parts.push('</g>');
	// Right axis.
	parts.push(`<g transform="translate(${innerWidth},0)">`);
	for (const v of ticks(d0, d1, 8)) {
		parts.push(`<g transform="translate(0,${y(v)})" style="opacity: 1;"><line x1="0" x2="5" y1="0" y2="0" style="${TICK_LINE}"></line><text dominant-baseline="central" text-anchor="start" transform="translate(10,0) rotate(0)" style="${TEXT}">${Math.abs(v / 1000)}k</text></g>`);
	}
	parts.push(`<line x1="0" x2="0" y1="0" y2="${innerHeight}" style="stroke: transparent; stroke-width: 1;"></line></g>`);
	// Bottom axis.
	parts.push(`<g transform="translate(0,${innerHeight})">`);
	monthTicks(12, 'text-before-edge');
	parts.push('</g>');
	// Bars, stacked: won from 0 up, pending on top of won, lost from 0 down.
	const bar = (key: keyof typeof COLORS, i: number, top: number, bottom: number) =>
		`<g transform="translate(${x(i)}, ${top})"><rect width="${bandwidth}" height="${bottom - top}" rx="0" ry="0" fill="${COLORS[key]}" stroke-width="0" stroke="${COLORS[key]}" focusable="false" data-testid="bar.item.${key}.${i}"></rect></g>`;
	shown.forEach((m, i) => parts.push(bar('won', i, y(m.won), y(0))));
	shown.forEach((m, i) => parts.push(m.pending ? bar('pending', i, y(m.won + m.pending), y(m.won)) : bar('pending', i, y(0), y(0))));
	shown.forEach((m, i) => parts.push(bar('lost', i, y(0), y(m.lost))));
	// Markers at 0.
	const zero = y(0);
	parts.push(`<g transform="translate(0, ${zero})"><line x1="0" x2="${innerWidth}" y1="0" y2="0" stroke="#000000" stroke-width="1" style="stroke-opacity: 0;"></line><text transform="translate(14, -14) rotate(-90)" text-anchor="start" dominant-baseline="central" style="fill: rgb(46, 188, 166);">${labels.won}</text></g>`);
	parts.push(`<g transform="translate(0, ${zero})"><line x1="0" x2="${innerWidth}" y1="0" y2="0" stroke="#000000" stroke-width="1" style="stroke: rgb(244, 117, 96); stroke-width: 1;"></line><text transform="translate(14, 14) rotate(-90)" text-anchor="end" dominant-baseline="central" style="fill: rgb(226, 92, 59);">${labels.lost}</text></g>`);
	parts.push('</g></svg>');
	return `<div style="overflow: visible; height: 0px; width: 0px;"><div style="position: relative;">${parts.join('')}</div></div>`;
}

const MULTIPLIER: Record<string, number> = { opportunity: 0.2, 'proposal-sent': 0.5, 'in-negociation': 0.8, delayed: 0.3 };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** acrm's getDealsChartData: deals grouped by their creation month (local time), in order of first appearance. */
export function dealsChartData(deals: readonly { created_at: string; stage: string; amount: number }[]): ChartMonth[] {
	const byMonth = new Map<string, typeof deals[number][]>();
	for (const deal of deals) {
		const d = wall(deal.created_at);
		const month = new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
		byMonth.set(month, [...(byMonth.get(month) ?? []), deal]);
	}
	return [...byMonth].map(([month, list]) => ({
		date: MONTHS[new Date(month).getMonth()]!,
		won: list.filter((d) => d.stage === 'won').reduce((a, d) => a + d.amount, 0),
		pending: list.filter((d) => !['won', 'lost'].includes(d.stage)).reduce((a, d) => a + d.amount * (MULTIPLIER[d.stage] ?? 0.5), 0),
		lost: list.filter((d) => d.stage === 'lost').reduce((a, d) => a - d.amount, 0),
	}));
}

export interface DealsChartData {
	readonly months: readonly ChartMonth[];
	readonly won: string;
	readonly lost: string;
	readonly currency: string;
}

/** nivo's tooltip over a bar: the month and the bar's amount, above the pointer. */
function chartTooltip(el: HTMLElement, chart: () => DealsChartData): () => void {
	let tip: HTMLElement | undefined;
	const hide = () => {
		tip?.remove();
		tip = undefined;
	};
	const move = (event: MouseEvent) => {
		const found = /^bar\.item\.(won|pending|lost)\.(\d+)$/.exec((event.target as Element).getAttribute('data-testid') ?? '');
		const box = el.querySelector<HTMLElement>('svg')?.parentElement;
		if (!found || !box) return hide();
		const { months, currency } = chart();
		const month = months.filter((m, i) => months.findIndex((o) => o.date === m.date) === i)[Number(found[2])]!;
		const value = month[found[1] as 'won' | 'pending' | 'lost'];
		if (!tip?.isConnected) {
			tip = document.createElement('div');
			tip.style.cssText = 'pointer-events: none; position: absolute; z-index: 10; top: 0px; left: 0px;';
			tip.innerHTML = '<div class="p-2 bg-secondary rounded shadow inline-flex items-center gap-1 text-secondary-foreground"><strong></strong><span style="display: contents;"></span></div>';
			box.append(tip);
		}
		tip.querySelector('strong')!.textContent = `${month.date}: `;
		tip.querySelector('span')!.textContent = `\u00a0${value > 0 ? '+' : ''}${value.toLocaleString(navigator.languages[0] ?? 'en-US', { style: 'currency', currency })}`;
		const at = box.getBoundingClientRect();
		tip.style.transform = `translate(${Math.round(event.clientX - at.left - tip.offsetWidth / 2)}px, ${Math.round(event.clientY - at.top - tip.offsetHeight - 14)}px)`;
	};
	el.addEventListener('mousemove', move);
	el.addEventListener('mouseleave', hide);
	return () => {
		el.removeEventListener('mousemove', move);
		el.removeEventListener('mouseleave', hide);
		hide();
	};
}

/** The attach that draws the chart into its element at the element's width, and again on resize or new data. */
export const drawDealsChart = (chart: DealsChartData) => (el: HTMLElement) => {
	let current = chart;
	let width = 0;
	const draw = () => {
		width = el.getBoundingClientRect().width;
		el.innerHTML = dealsChartSvg(current.months, width, current);
	};
	draw();
	// It reports the size it starts with, too.
	const observer = new ResizeObserver(() => el.getBoundingClientRect().width !== width && draw());
	observer.observe(el);
	const stopTooltip = chartTooltip(el, () => current);
	return {
		update(next: DealsChartData) {
			current = next;
			draw();
		},
		cleanup() {
			observer.disconnect();
			stopTooltip();
		},
	};
};
