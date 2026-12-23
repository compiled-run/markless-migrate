import { fromZonedTime } from 'date-fns-tz';
import { getItem } from '@/lib/storage';

/** Two days (yyyy-mm-dd) as an address writes a range: from the first moment of one to the last of the other, here. */
export function rangeOfDays(from: string, to: string): string {
	return `range:${+new Date(`${from}T00:00:00`)}:${+new Date(`${to}T23:59:59.999`)}`;
}

/** The first moment of a day where the visitor's clock is set, as the API takes it. */
export function startOfDayIn(day: string): string {
	return fromZonedTime(
		`${day}T00:00:00`,
		getItem('umami.timezone') || Intl.DateTimeFormat().resolvedOptions().timeZone,
	).toISOString();
}

/** How a range `rangeOfDays` made is shown, as the server writes one. */
export function rangeText(range: string): string {
	if (!range.startsWith('range:')) return '';
	const [from = '', to = ''] = range
		.slice(6)
		.split(':')
		.map((time) =>
			new Date(Number(time)).toLocaleDateString(document.documentElement.lang || 'en-US', {
				dateStyle: 'medium',
			}),
		);
	return from === to ? from : `${from} — ${to}`;
}
