// Months of days for the calendar, as yyyy-mm-dd: no time of day, no zone.
export type Day = {
	readonly iso: string;
	readonly text: string;
	readonly name: string;
	readonly hidden: boolean;
	readonly off: boolean;
	readonly outside: boolean;
	readonly today: boolean;
	readonly look: '' | 'single' | 'start' | 'middle' | 'end' | 'only';
};
export type Month = {
	readonly key: string;
	readonly title: string;
	readonly weeks: readonly { readonly key: string; readonly days: readonly Day[] }[];
};

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);
export const isoOf = (date: Date) => date.toISOString().slice(0, 10);
export const isoToday = () => {
	const now = new Date();
	return isoOf(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
};

export function addDays(iso: string, days: number): string {
	const date = utc(iso);
	date.setUTCDate(date.getUTCDate() + days);
	return isoOf(date);
}

/** The first day of the month `months` away. */
export function addMonths(iso: string, months: number): string {
	const date = utc(iso);
	return isoOf(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1)));
}

export const weekdays = (locale: string) =>
	Array.from({ length: 7 }, (_, i) => ({
		key: i,
		short: new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
			.format(new Date(Date.UTC(2023, 0, 1 + i)))
			.slice(0, 2),
	}));

export function monthsOf({
	today,
	first,
	count,
	from,
	to,
	min,
	max,
	locale,
	range,
}: {
	today: string;
	first: string;
	count: number;
	from: string;
	to: string;
	min: string;
	max: string;
	locale: string;
	range: boolean;
}): Month[] {
	const long = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
	const title = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
	const look = (iso: string): Day['look'] => {
		if (!range) return iso === from ? 'single' : '';
		if (iso === from) return !to || from === to ? 'only' : 'start';
		if (iso === to) return 'end';
		return from && to && iso > from && iso < to ? 'middle' : '';
	};
	return Array.from({ length: count }, (_, i) => {
		const start = addMonths(first, i);
		const month = start.slice(0, 7);
		const weeks = [];
		for (let day = addDays(start, -utc(start).getUTCDay()); day.slice(0, 7) <= month;) {
			const days: Day[] = [];
			for (let n = 0; n < 7; n++, day = addDays(day, 1)) {
				const outside = day.slice(0, 7) !== month;
				days.push({
					iso: day,
					text: String(utc(day).getUTCDate()),
					name: long.format(utc(day)),
					outside,
					hidden: outside && range,
					off: day < min || day > max,
					today: day === today,
					look: outside ? '' : look(day),
				});
			}
			weeks.push({ key: days[0]!.iso, days });
		}
		return { key: month, title: title.format(utc(start)), weeks };
	});
}

/** Arrow keys walk the days on show. */
export function stepDays(event: KeyboardEvent): void {
	const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
	const at = (event.target as HTMLElement).dataset.day;
	if (!step || !at) return;
	event.preventDefault();
	(event.currentTarget as HTMLElement)
		.querySelector<HTMLElement>(`[data-day="${addDays(at, step)}"]:not([disabled])`)
		?.focus();
}

/** The last day the original lets anyone pick: the end of this year, or half a year from now. */
export function lastDay(): string {
	const today = isoToday();
	const half = addDays(addMonths(today, 6), Number(today.slice(8)) - 1);
	const year = `${today.slice(0, 4)}-12-31`;
	return half > year ? half : year;
}
