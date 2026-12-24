// The range a page's address asks for (the original's useDateRange and useDateParameters), worked out on the server.
// `startDate` and `endDate` are clock times in the visitor's zone, as date-fns-tz makes them; `startAt` and `endAt` are
// the moments the API is asked for.
import { differenceInDays, isAfter, isSameDay } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { DEFAULT_DATE_RANGE_VALUE } from '@/lib/constants';
import { formatDate, getCompareDate, getOffsetDateRange, parseDateRange } from '@/lib/date';
import type { DateRange } from '@/lib/types';
import { t } from '../lib/i18n.ts';
import { prefs } from './prefs.ts';
import type { ListQuery } from './lists.ts';

const UNITS: Readonly<Record<string, readonly [string, string]>> = {
	'0week': ['day', 'hour'],
	'7day': ['day', 'hour'],
	'0month': ['day', 'hour'],
	'30day': ['day', 'hour'],
	'90day': ['day', 'month'],
	'6month': ['month', 'day'],
};
const KNOWN_UNITS = ['minute', 'hour', 'day', 'month', 'year'];

/** An address holds a custom range in the browser's own zone; here it becomes the same clock time. */
const clock = (moment: Date | number, zone: string) => toZonedTime(moment, zone);
/** And back: a clock time as an address writes it. */
export const rangeValue = (start: Date, end: Date): string => {
	const { zone } = prefs();
	return `range:${fromZonedTime(start, zone).getTime()}:${fromZonedTime(end, zone).getTime()}`;
};

export function datesOf(query: ListQuery) {
	const { timezone, zone, locale, range } = prefs();
	const date = query.date ?? '';
	const unit = KNOWN_UNITS.includes(query.unit ?? '') ? query.unit! : '';
	const offset = Number(query.offset) || 0;
	const read = (value: string) => parseDateRange(value, unit, locale, timezone);
	let span: DateRange = read(date || range) ?? read(DEFAULT_DATE_RANGE_VALUE);
	if (span.value.startsWith('range'))
		span = { ...span, startDate: clock(span.startDate, zone), endDate: clock(span.endDate, zone) };
	if (offset) span = getOffsetDateRange(span, offset);
	const now = toZonedTime(new Date(), timezone);
	const compare = query.compare === 'yoy' ? 'yoy' : 'prev';
	const toUtc = (time: Date) => fromZonedTime(time, timezone);
	// The range before is as many hours long, whatever the clocks did in between
	const before = (
		compare === 'yoy'
			? getCompareDate(compare, span.startDate, span.endDate, now)
			: getCompareDate(compare, toUtc(span.startDate), toUtc(span.endDate), new Date())
	) as { startDate: Date; endDate: Date };
	if (compare === 'prev') {
		before.startDate = toZonedTime(before.startDate, timezone);
		before.endDate = toZonedTime(before.endDate, timezone);
	}
	return {
		startDate: span.startDate,
		endDate: span.endDate,
		unit: span.unit as string,
		value: span.value,
		offset,
		compare,
		compareStart: before.startDate,
		compareEnd: before.endDate,
		isAllTime: date.endsWith(':all'),
		isCustom: date.startsWith('range:'),
		hasComparison: !(before.endDate < before.startDate),
		now,
		toUtc,
		fromUtc: (time: Date) => toZonedTime(time, timezone),
		asked: { startAt: +toUtc(span.startDate), endAt: +toUtc(span.endDate), unit: span.unit as string, timezone },
	};
}

export type Dates = ReturnType<typeof datesOf>;
export type Choice = { readonly value: string; readonly label: string; readonly divider?: boolean };

const day = (date: Date) => formatDate(date, 'yyyy-MM-dd');

/** The date control: arrows, the list of ranges, the days the calendar starts with. */
export function dateControl(
	dates: Dates,
	query: ListQuery,
	allTime: { startDate?: string; endDate?: string } | undefined,
) {
	const { locale } = prefs();
	const options: Choice[] = [
		{ value: '0day', label: t('label.today') },
		{ value: '24hour', label: t('label.last-hours', { x: '24' }) },
		{ value: '0week', label: t('label.this-week'), divider: true },
		{ value: '7day', label: t('label.last-days', { x: '7' }) },
		{ value: '0month', label: t('label.this-month'), divider: true },
		{ value: '30day', label: t('label.last-days', { x: '30' }) },
		{ value: '90day', label: t('label.last-days', { x: '90' }) },
		{ value: '0year', label: t('label.this-year') },
		{ value: '6month', label: t('label.last-months', { x: '6' }), divider: true },
		{ value: '12month', label: t('label.last-months', { x: '12' }) },
	];
	const all =
		allTime?.startDate && allTime.endDate
			? `range:${+new Date(allTime.startDate)}:${+new Date(allTime.endDate)}:all`
			: '';
	if (all) options.push({ value: 'all', label: t('label.all-time'), divider: true });
	options.push({ value: 'custom', label: t('label.custom-range'), divider: true });
	const selected = dates.isAllTime ? 'all' : dates.value;
	const shown = dates.isCustom || dates.offset !== 0;
	return {
		options,
		selected,
		all,
		calendar: shown,
		text: shown
			? spanText(dates.startDate, dates.endDate, locale)
			: (options.find((one) => one.value === selected)?.label ?? t('label.select-date')),
		arrows: !dates.isAllTime && !dates.isCustom,
		last: dates.isAllTime || isAfter(dates.endDate, dates.now),
		offset: dates.offset,
		from: day(dates.startDate),
		to: day(dates.endDate),
		compare: dates.compare as string,
		isAllTime: dates.isAllTime,
		units: unitControl(query),
		today: day(dates.now),
	};
}
export type DateControl = ReturnType<typeof dateControl>;

function unitControl(query: ListQuery): { readonly value: string; readonly options: readonly Choice[] } | null {
	const units = UNITS[query.date || prefs().range];
	return units
		? { value: query.unit ?? units[0], options: units.map((unit) => ({ value: unit, label: t(`label.${unit}`) })) }
		: null;
}

/** The original's DateDisplay. */
export function spanText(start: Date, end: Date, locale: string): string {
	const first = formatDate(start, 'PP', locale);
	return differenceInDays(end, start) === 0 || isSameDay(start, end)
		? first
		: `${first} — ${formatDate(end, 'PP', locale)}`;
}
