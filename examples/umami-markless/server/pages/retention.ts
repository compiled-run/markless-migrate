// /websites/:websiteId/retention: of the visitors first seen on a day, how many came back.
import { addMonths, differenceInCalendarDays, endOfMonth, startOfMonth } from 'date-fns';
import { GET as retentionRoute } from '@/app/api/websites/[websiteId]/retention/route';
import { formatDate, parseBackendDate } from '@/lib/date';
import { formatLongNumber } from '@/lib/format';
import { rangeValue } from '../dates.ts';
import { prefs } from '../prefs.ts';
import { sectionOf } from '../section.ts';
import { loadControls, loadHeader } from './overview.ts';

const DAYS = [1, 2, 3, 4, 5, 6, 7, 14, 21, 28];
type Row = { date: string; day: number; visitors: number; percentage: number };

export async function loadRetention(
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/retention`, search, shareToken);
	const { dates } = section;
	const { locale } = prefs();
	const from = startOfMonth(dates.startDate);
	const to = endOfMonth(dates.startDate);
	const [header, controls, data] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, section.query, dates, { canFilter, shareToken }),
		section.get<Row[]>(retentionRoute, { ...section.asked, startAt: +dates.toUtc(from), endAt: +dates.toUtc(to) }),
	]);
	const byCohort = new Map(data.map((row) => [`${row.date} ${row.day}`, Number(row.percentage) || 0]));
	const rows = data
		.filter(({ day }) => day === 0)
		.map(({ date, visitors }) => {
			const day = parseBackendDate(date);
			const last = differenceInCalendarDays(to, day);
			return {
				key: date,
				date: formatDate(day, 'PP', locale),
				visitors: formatLongNumber(visitors),
				cells: DAYS.filter((n) => n <= last).map((n) => ({
					key: n,
					percent: byCohort.get(`${date} ${n}`) ?? 0,
				})),
			};
		});
	// No fixed scale fits every website, so shade relative to the best visible cell
	const top = Math.max(0, ...rows.flatMap(({ cells }) => cells.map(({ percent }) => percent)));
	const month = (moved: Date) => rangeValue(startOfMonth(moved), endOfMonth(moved));
	const thisYear = dates.now.getFullYear();
	const year = from.getFullYear();
	// The square root keeps later days visible next to the first; at most 60% so that the text stays readable
	return {
		header,
		controls,
		days: DAYS,
		month: month(from),
		months: Array.from({ length: 12 }, (_, i) => ({
			value: month(new Date(year, i, 1)),
			label: formatDate(new Date(year, i, 1), 'MMMM', locale),
		})),
		years: Array.from({ length: 10 }, (_, i) => ({
			value: month(addMonths(from, (thisYear - i - year) * 12)),
			label: String(thisYear - i),
		})),
		rows: rows.map((row) => ({
			...row,
			cells: row.cells.map(({ key, percent }) => ({
				key,
				text: percent ? `${percent.toFixed(2)}%` : '',
				shade: top ? Math.round(Math.sqrt(percent / top) * 60) : 0,
			})),
		})),
	};
}
export type RetentionView = Awaited<ReturnType<typeof loadRetention>>;
