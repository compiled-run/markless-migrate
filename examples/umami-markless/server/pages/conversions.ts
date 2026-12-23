// /websites/:websiteId/goals and /funnels: how many visitors got where the site wants them. A goal is one step, a funnel
// two to eight; both are shown, opened in full and changed the same way.
import { GET as funnelBreakdownRoute } from '@/app/api/websites/[websiteId]/funnels/[funnelId]/breakdown/route';
import { GET as funnelChartRoute } from '@/app/api/websites/[websiteId]/funnels/[funnelId]/chart/route';
import { GET as funnelStatsRoute } from '@/app/api/websites/[websiteId]/funnels/[funnelId]/stats/route';
import { GET as funnelTimesRoute } from '@/app/api/websites/[websiteId]/funnels/[funnelId]/times/route';
import { GET as funnelsRoute } from '@/app/api/websites/[websiteId]/funnels/route';
import { GET as goalBreakdownRoute } from '@/app/api/websites/[websiteId]/goals/[goalId]/breakdown/route';
import { GET as goalChartRoute } from '@/app/api/websites/[websiteId]/goals/[goalId]/chart/route';
import { GET as goalStatsRoute } from '@/app/api/websites/[websiteId]/goals/[goalId]/stats/route';
import { GET as goalSummaryRoute } from '@/app/api/websites/[websiteId]/goals/[goalId]/summary/route';
import { GET as goalsRoute } from '@/app/api/websites/[websiteId]/goals/route';
import { CHART_COLORS } from '@/lib/constants';
import { formatLongNumber } from '@/lib/format';
import type { FunnelResult } from '@/queries/sql/funnels/getFunnel';
import type { Definition } from '../../lib/definitions.ts';
import { operatorText } from '../../lib/fields.ts';
import { t } from '../../lib/i18n.ts';
import { barChart, type ChartView } from '../charts.ts';
import { formatDuration, formatPercent } from '../percent.ts';
import { sectionOf, type Section } from '../section.ts';
import { typeCell } from '../session-cells.ts';
import { loadControls, loadHeader } from './overview.ts';

export type Of = 'goals' | 'funnels';
const ROUTES = {
	goals: {
		list: goalsRoute,
		stats: goalStatsRoute,
		more: goalSummaryRoute,
		breakdown: goalBreakdownRoute,
		chart: goalChartRoute,
		id: 'goalId',
	},
	funnels: {
		list: funnelsRoute,
		stats: funnelStatsRoute,
		more: funnelTimesRoute,
		breakdown: funnelBreakdownRoute,
		chart: funnelChartRoute,
		id: 'funnelId',
	},
} as const;

export type Step = {
	readonly key: number;
	readonly isPage: boolean;
	readonly value: string;
	readonly did: string;
	/** What an event's data has to say, a line for each. */
	readonly filters: string;
	readonly count: string;
	readonly title: string;
	/** Of those who took the step before it: the bar. */
	readonly part: number;
	/** Of those who took the first: the number beside the bar, and the bar when opened in full. */
	readonly all: number;
	readonly percent: string;
	readonly fromPrevious: string;
	readonly lost: string;
	readonly lostPart: string;
	readonly fell: string;
};
export type Card = {
	readonly key: string;
	readonly label: string;
	readonly text: string;
	readonly title: string;
	readonly note: string;
	readonly isPage: boolean | null;
};
export type Conversion = {
	readonly id: string;
	readonly name: string;
	readonly strict: boolean;
	readonly steps: readonly Step[];
	readonly cards: readonly Card[];
	/** What its form starts with, for those who may change it. */ readonly definition: Definition | null;
};

const card = (
	key: string,
	label: string,
	text: string,
	title = '',
	note = '',
	isPage: boolean | null = null,
): Card => ({ key, label: t(`label.${label}`), text, title, note, isPage });

function stepsOf(results: readonly FunnelResult[]): Step[] {
	return results.map(({ type, value, filters, visitors, previous, dropped, dropoff, remaining }, i) => ({
		key: i,
		isPage: type === 'path',
		value,
		did: t(type === 'path' ? 'message.viewed-page' : 'message.triggered-event'),
		filters: (filters ?? [])
			.map((one) => `${one.property} ${operatorText(one.operator).toLowerCase()} ${one.value}`)
			.join('\n'),
		count: `${formatLongNumber(visitors)} ${t('label.visitors').toLowerCase()}`,
		title: String(visitors),
		part: Math.min(1, (visitors || 0) / (previous || 1)),
		all: remaining || 0,
		percent: formatPercent(remaining),
		fromPrevious: formatPercent(i ? 1 - dropoff : remaining),
		lost: i ? formatLongNumber(dropped) : '',
		lostPart: `-${formatPercent(dropoff)}`,
		fell: i && previous > 0 ? `${formatLongNumber(dropped)} (${formatPercent(dropoff)})` : '',
	}));
}

/** The step that loses the largest share of those who reached it; two steps leave nothing to compare. */
function worstOf(results: readonly FunnelResult[]): FunnelResult | undefined {
	if (results.length < 3) return undefined;
	return results
		.slice(1)
		.reduce<FunnelResult | undefined>(
			(worst, step) =>
				step.previous > 0 && step.dropped > 0 && (!worst || step.dropoff > worst.dropoff) ? step : worst,
			undefined,
		);
}

/** One goal or funnel with its numbers. A share is not given what its form would start with. */
export async function conversionOf(
	section: Section,
	of: Of,
	{ id, name, parameters, description }: any,
): Promise<Conversion> {
	const stats = await section.get(ROUTES[of].stats, section.asked, { [ROUTES[of].id]: id });
	const shared = { id, name, strict: !!parameters.strict };
	const steps =
		of === 'goals'
			? [{ type: parameters.type, value: parameters.value, filters: [] }]
			: parameters.steps.map((step: any) => ({ ...step, filters: step.filters ?? [] }));
	const definition = section.shareToken
		? null
		: {
				id,
				name,
				description: description ?? '',
				window: String(parameters.window ?? 60),
				strict: !!parameters.strict,
				steps,
			};
	if (of === 'goals') {
		const num = Number(stats.num) || 0;
		const total = Number(stats.total) || 0;
		const part = total ? num / total : 0;
		const step = {
			...stepsOf([
				{
					type: parameters.type,
					value: parameters.value,
					visitors: num,
					previous: total,
					dropped: 0,
					dropoff: 0,
					remaining: part,
				},
			])[0]!,
			count: `${formatLongNumber(num)} / ${formatLongNumber(total)}`,
			title: `${num} / ${total}`,
		};
		return {
			...shared,
			definition,
			steps: [step],
			cards: [
				card('rate', 'conversion-rate', formatPercent(part)),
				card('visitors', 'visitors', `${formatLongNumber(total)} → ${formatLongNumber(num)}`, String(num)),
			],
		};
	}
	const results = stats as FunnelResult[];
	const first = results[0]?.visitors || 0;
	const last = results.at(-1)?.visitors || 0;
	const worst = worstOf(results);
	return {
		...shared,
		definition,
		steps: stepsOf(results),
		cards: [
			card('rate', 'conversion-rate', formatPercent(first ? last / first : 0)),
			card('visitors', 'visitors', `${formatLongNumber(first)} → ${formatLongNumber(last)}`, String(last)),
			...(worst
				? [
						card(
							'worst',
							'biggest-dropoff',
							`-${formatPercent(worst.dropoff)}`,
							'',
							worst.value,
							worst.type === 'path',
						),
					]
				: []),
		],
	};
}

export async function loadConversions(
	of: Of,
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/${of}`, search, shareToken);
	const list = async () => {
		const { data } = await section.get<{ data: any[] }>(ROUTES[of].list);
		return Promise.all(data.map((one) => conversionOf(section, of, one)));
	};
	const [header, controls, all] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, section.query, section.dates, { canFilter, shareToken }),
		list(),
	]);
	return { of, header, controls, all, canEdit: !shareToken };
}
export type ConversionsView = Awaited<ReturnType<typeof loadConversions>>;

type Asked = { of?: string; id?: string; field?: string };
const routesOf = ({ of }: Asked) => ROUTES[of === 'funnels' ? 'funnels' : 'goals'];
const asking = <T = any>(section: Section, asked: Asked, what: 'more' | 'breakdown' | 'chart' | 'stats', extra = {}) =>
	section.get<T>(
		routesOf(asked)[what] as typeof goalStatsRoute,
		{ ...section.asked, ...extra },
		{ [routesOf(asked).id]: asked.id ?? '' },
	);

export type ConversionMore = {
	readonly cards: readonly Card[];
	/** The usual time from the step before, a word per step. */ readonly times: readonly string[];
};

/** What the full view asks for when it opens: how often, and how long it took. */
export async function conversionMore(section: Section, asked: Asked): Promise<ConversionMore> {
	const time = (seconds: number | null | undefined) => (seconds == null ? '' : formatDuration(seconds));
	const last = (seconds: number | null | undefined) =>
		seconds == null ? [] : [card('time', 'median-time-to-convert', time(seconds), String(seconds))];
	if (asked.of === 'funnels') {
		const { total, steps } = await asking(section, asked, 'more');
		return { cards: last(total), times: steps.map(time) };
	}
	const [{ completions, median }, { num }] = await Promise.all([
		asking(section, asked, 'more'),
		asking(section, asked, 'stats'),
	]);
	const each = Number(num) > 0 ? `${Number((completions / num).toFixed(1))} ${t('label.per-visitor')}` : '';
	return {
		cards: [
			card('completions', 'completions', formatLongNumber(completions), String(completions), each),
			...last(median),
		],
		times: [],
	};
}

export type Share = {
	readonly key: string;
	readonly percent: string;
	readonly part: number;
	readonly count: string;
	readonly title: string;
	readonly base: boolean;
};
export type BreakdownRow = {
	readonly key: string;
	readonly text: string;
	readonly icon: string;
	readonly glyph: string;
	readonly visitors: string;
	readonly title: string;
	readonly first: readonly Share[];
	readonly previous: readonly Share[];
	readonly rate: string;
};
export type ConversionRows = { readonly field: string; readonly label: string; readonly rows: readonly BreakdownRow[] };

/** The same by device, browser, system or country. */
export async function conversionRows(section: Section, asked: Asked): Promise<ConversionRows> {
	const field = (asked.field ?? 'device') as 'device' | 'browser' | 'os' | 'country';
	const rows = await asking<any[]>(section, asked, 'breakdown', { field });
	const share = (key: number, count: number, of: number, base = false): Share => {
		const part = base ? 1 : count / of || 0;
		return {
			key: String(key),
			percent: formatPercent(part),
			part: Math.min(1, part),
			count: formatLongNumber(count),
			title: String(count),
			base,
		};
	};
	return {
		field,
		label: t(`label.${field}`),
		rows: rows.map((row): BreakdownRow => {
			const {
				text = '',
				icon = '',
				glyph = '',
			} = row.name ? typeCell(field, row.name) : { ...typeCell(field, ''), text: t('label.unknown') };
			const goal = !Array.isArray(row.visitors);
			const counts: number[] = goal ? [Number(row.visitors), Number(row.converted)] : row.visitors.map(Number);
			return {
				key: row.name || '-',
				text,
				icon,
				glyph,
				visitors: goal ? formatLongNumber(counts[0]!) : '',
				title: goal ? String(counts[0]) : '',
				first: goal
					? [share(1, counts[1]!, counts[0]!)]
					: counts.map((count, i) => share(i, count, counts[0]!, i === 0)),
				previous: goal ? [] : counts.map((count, i) => share(i, count, counts[i - 1] ?? 0, i === 0)),
				rate: goal ? '' : formatPercent(counts.at(-1)! / counts[0]!),
			};
		}),
	};
}

export async function conversionChart(
	section: Section,
	asked: Asked,
): Promise<{ readonly id: string; readonly chart: ChartView }> {
	const rows = await asking<{ t: string; entered: number; converted: number }[]>(section, asked, 'chart');
	const label = t('label.conversion-rate');
	return {
		id: asked.id ?? '',
		chart: barChart(
			section.dates,
			[
				{
					kind: 'rate',
					label,
					color: CHART_COLORS[0],
					drawn: 'line',
					tip: (value) => `${value}% ${label}`,
					rows: rows.map(({ t: x, entered, converted }) => ({
						x,
						y: entered ? Math.round((converted / entered) * 1000) / 10 : 0,
					})),
				},
			],
			{ axis: 'percent' },
		),
	};
}
