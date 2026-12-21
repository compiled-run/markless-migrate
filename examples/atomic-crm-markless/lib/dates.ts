// Date texts the original writes: date-fns formatRelative (en-US) as acrm/misc/RelativeDate.tsx uses it, and the
// Intl formats of ra-core's DateField, in the visitor's time zone (lib/zone.ts).
import { wall } from './zone.ts';

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const time = (d: Date) => new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(d);
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** date-fns differenceInDays: whole days between, counted on local calendar days and the time of day. */
function differenceInDays(left: Date, right: Date): number {
	const sign = left.getTime() - right.getTime() < 0 ? -1 : 1;
	const calendar = Math.round((startOfDay(left).getTime() - startOfDay(right).getTime()) / 864e5);
	const difference = Math.abs(calendar);
	const shifted = new Date(left);
	shifted.setDate(left.getDate() - sign * difference);
	const notFull = Number(sign * (shifted.getTime() - right.getTime()) < 0 ? 1 : 0) as 0 | 1;
	const result = sign * (difference - notFull);
	return result === 0 ? 0 : result;
}

/** formatRelative(date, now, enUS): last Friday at 5:46 AM, yesterday at…, today at…, tomorrow at…, Monday at…, else 12/11/2026. */
export function formatRelativeDate(value: string): string {
	const now = wall();
	const date = wall(value);
	if (differenceInDays(now, date) > 6) return new Intl.DateTimeFormat('en').format(date);
	const diff = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / 864e5);
	const pad = (n: number) => String(n).padStart(2, '0');
	const other = `${pad(date.getMonth() + 1)}/${pad(date.getDate())}/${date.getFullYear()}`;
	if (diff < -6) return other;
	if (diff < -1) return `last ${WEEKDAYS[date.getDay()]} at ${time(date)}`;
	if (diff < 0) return `yesterday at ${time(date)}`;
	if (diff < 1) return `today at ${time(date)}`;
	if (diff < 2) return `tomorrow at ${time(date)}`;
	if (diff < 7) return `${WEEKDAYS[date.getDay()]} at ${time(date)}`;
	return other;
}

/** ra-core DateField with showTime: toLocaleString. */
export const dateTime = (value: string) => wall(value).toLocaleString('en-US');
/** ra-core DateField: toLocaleDateString. */
export const dateOnly = (value: string) => wall(value).toLocaleDateString('en-US');
