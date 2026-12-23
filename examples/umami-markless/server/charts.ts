// The numbers of a chart over time, ready to draw: the bars, what the axis writes under them, where a press leads.
import { colord } from 'colord';
import { isSameDay } from 'date-fns';
import { getAnnotationDateRangeValue } from '@/lib/annotations';
import { hex6 } from '@/lib/colors';
import { CHART_COLORS } from '@/lib/constants';
import { alignCompareSeries, DATE_FUNCTIONS, formatDate, generateTimeSeries, minDate } from '@/lib/date';
import { t } from '../lib/i18n.ts';
import { rangeValue, type Dates } from './dates.ts';
import { prefs } from './prefs.ts';

export type Series = {
	/** What the series is: one of the traffic chart's own, or a name of the data's. The legend hides by it. */
	readonly kind: string;
	readonly label: string;
	readonly values: readonly (number | null)[];
	readonly titles: readonly string[];
	/** `r, g, b`, for a series that is not one of the traffic chart's own. */
	readonly color?: string;
	/** Drawn as a line, as one with the area under it filled, or as bars of the full colour. */
	readonly drawn?: 'line' | 'area' | 'solid';
	/** What the label over a bar says, where that is not a plain count and the series' name. */
	readonly tips?: readonly string[];
};
export type ChartView = {
	readonly unit: string;
	readonly stacked: boolean;
	/** What the axis counts in, where that is not a plain number. */
	readonly axis?: 'percent' | 'time' | 'score';
	/** The start of each bar's time, as a clock time; and what the axis writes under it. */
	readonly times: readonly string[];
	readonly labels: readonly string[];
	/** Where a press on each bar goes, for a chart whose bars open. */
	readonly opens: readonly string[];
	readonly series: readonly Series[];
	readonly marks: readonly {
		readonly at: number;
		readonly text: string;
		readonly date: string;
		readonly opens: string;
	}[];
	/** Each bar's time as the API is asked for it, for the notes written in it. */
	readonly spans: readonly string[];
};

const TITLES: Readonly<Record<string, string>> = {
	millisecond: 'T',
	second: 'pp',
	minute: 'p',
	hour: 'p - PP',
	day: 'PPPP',
	week: 'PPPP',
	month: 'LLLL yyyy',
	quarter: 'qqq',
	year: 'yyyy',
};
const functions = (unit: string) => (DATE_FUNCTIONS as any)[unit];

function axisLabel(date: Date, unit: string, locale: string): string {
	if (unit === 'minute' || unit === 'hour') return formatDate(date, 'p', locale);
	if (unit === 'week') return formatDate(date, 'PP', locale);
	if (unit === 'day') return formatDate(date, 'PP', locale).replace(/\W*20\d{2}\W*/, '');
	return formatDate(date, unit === 'month' ? 'MMM' : 'yyyy', locale);
}

export type Span = { readonly unit: string; readonly startDate: Date; readonly endDate: Date };

/** The bars between two clock times, one per unit, and nothing where the database had nothing. */
export function timeline({ startDate, endDate }: Omit<Span, 'unit'>, unit: string): Date[] {
	const { add, start } = functions(unit);
	const times: Date[] = [];
	for (let time = start(startDate); time <= start(endDate); time = add(time, 1)) times.push(time);
	return times;
}

export type Line = {
	readonly kind: string;
	readonly label: string;
	readonly rows: readonly any[];
	readonly color?: string;
	readonly drawn?: Series['drawn'];
	readonly tip?: (value: number) => string;
};

/** Rows of `x` (a time) and `y` as bars; `opens` when a press on a bar narrows the page to its time. */
export function barChart(
	{ unit, startDate, endDate }: Span,
	lines: readonly Line[],
	{ stacked = false, opens = false, axis }: { stacked?: boolean; opens?: boolean; axis?: ChartView['axis'] } = {},
): ChartView {
	const { locale } = prefs();
	const times = timeline({ startDate, endDate }, unit);
	const { start, end } = functions(unit);
	return {
		unit,
		stacked,
		axis,
		times: times.map((time) => formatDate(time, "yyyy-MM-dd'T'HH:mm:ss")),
		labels: times.map((time) => axisLabel(time, unit, locale)),
		opens:
			opens && unit !== 'hour' && unit !== 'minute'
				? times.map((time) => rangeValue(start(time), end(time)))
				: [],
		series: (lines.length ? lines : [{ kind: 'none', label: '', rows: [] }]).map(
			({ kind, label, rows, color, drawn, tip }: Line): Series => {
				const filled = generateTimeSeries(rows as any[], startDate, endDate, unit, 'en-US') as {
					x: string;
					y: number | null;
					d?: string;
				}[];
				return {
					kind,
					label,
					values: filled.map(({ y }) => (y === null ? null : Number(y))),
					titles: filled.map(({ d }, i) =>
						formatDate(d ? new Date(String(d).replace(/Z$/, '')) : times[i]!, TITLES[unit], locale),
					),
					...(color && { color: rgb(color) }),
					...(drawn && { drawn }),
					...(tip && { tips: filled.map(({ y }) => tip(Number(y))) }),
				};
			},
		),
		marks: [],
		spans: [],
	};
}

const rgb = (color: string): string => {
	const { r, g, b } = colord(color).toRgb();
	return `${r}, ${g}, ${b}`;
};

/** Rows of a name, a time and a count as one line per name, coloured in the order given or, as events are, by name. */
export function linesOf(rows: readonly { x: string; t: string; y: number }[], names?: readonly string[]): Line[] {
	const lines = new Map<string, any[]>((names ?? []).map((name) => [name, []]));
	for (const { x, t, y } of rows) {
		if (!lines.has(x)) lines.set(x, []);
		lines.get(x)!.push({ x: t, y });
	}
	const colors = names ? undefined : namedColors([...lines.keys()]);
	return [...lines].map(([name, points], i) => ({
		kind: `s${hex6(name)}`,
		label: name,
		rows: points,
		color: colors?.get(name) ?? CHART_COLORS[i % CHART_COLORS.length],
	}));
}

/** An event keeps its colour from one range to the next: it is worked out from its name (the original's EventsChart). */
function namedColors(names: readonly string[]): Map<string, string> {
	const chosen = new Map<string, string>();
	const used = new Set<string>();
	const hash = (name: string) => parseInt(hex6(name), 16);
	for (const name of [...names].sort((a, b) => hash(a) - hash(b))) {
		const at = (hash(name) >>> 4) % CHART_COLORS.length;
		const free = CHART_COLORS.map((_, i) => CHART_COLORS[(at + i) % CHART_COLORS.length]!).find(
			(color) => !used.has(color),
		);
		const color = free ?? CHART_COLORS[at]!;
		used.add(color);
		chosen.set(name, color);
	}
	return chosen;
}

/** Visitors and views, the period before when it is asked for, and the notes on their days. */
export function chartOf(data: any, dates: Dates, notes: readonly any[] = []): ChartView {
	const { locale } = prefs();
	const { unit, startDate, endDate } = dates;
	const until = minDate(dates.now, endDate);
	const before = (rows: any[]) =>
		alignCompareSeries(rows, dates.fromUtc(new Date(data.compare.startDate)), startDate, until, unit);
	const old = `(${t('label.previous')})`;
	const chart = barChart(
		dates,
		[
			{ kind: 'visitors', label: t('label.visitors'), rows: data.sessions },
			{ kind: 'views', label: t('label.views'), rows: data.pageviews },
			...(data.compare
				? [
						{ kind: 'oldViews', label: `${t('label.views')} ${old}`, rows: before(data.compare.pageviews) },
						{
							kind: 'oldVisitors',
							label: `${t('label.visitors')} ${old}`,
							rows: before(data.compare.sessions),
						},
					]
				: []),
		],
		{ opens: true },
	);
	const times = timeline(dates, unit);
	const { start, end } = functions(unit);
	const open = chart.opens.length > 0;
	const canOpen = open && !isSameDay(startDate, endDate);
	return {
		...chart,
		marks: notes
			.filter(({ allDay }) => open || allDay === false)
			.flatMap(({ date, note, allDay }) => {
				const when = dates.fromUtc(new Date(date));
				const at = times.findLastIndex((time) => time <= when);
				if (at < 0) return [];
				// Months hold notes of several days: a press opens the month
				const opens = canOpen ? clockRange(when, allDay !== false) : '';
				return [
					{
						at,
						text: note as string,
						date: formatDate(when, allDay === false ? 'PP p' : 'PP', locale),
						opens,
					},
				];
			}),
		spans: times.map((time) => `${+dates.toUtc(start(time))}:${+dates.toUtc(end(time))}`),
	};
}

function clockRange(when: Date, allDay: boolean): string {
	const [, from = '', to = ''] = getAnnotationDateRangeValue(when, allDay).split(':');
	return rangeValue(new Date(+from), new Date(+to));
}
