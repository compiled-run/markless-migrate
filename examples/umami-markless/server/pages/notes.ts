// The notes written on a site, twenty at a time: those of the page's range, of one bar of its chart, or all.
import { GET as notesRoute } from '@/app/api/websites/[websiteId]/annotations/route';
import { getAnnotationDateRangeValue } from '@/lib/annotations';
import { formatDate } from '@/lib/date';
import { t } from '../../lib/i18n.ts';
import { ask } from '../ask.ts';
import { datesOf, rangeValue } from '../dates.ts';
import { queryOf } from '../lists.ts';
import { prefs } from '../prefs.ts';

const SIZE = 20;

export type Note = {
	readonly id: string;
	readonly text: string;
	readonly date: string;
	readonly day: string;
	readonly opens: string;
};
export type NotesAnswer = {
	readonly rows: readonly Note[];
	readonly records: string;
	readonly pages: string;
	readonly last: boolean;
};

export async function loadNotes(params: URLSearchParams, shareToken?: string): Promise<NotesAnswer> {
	const { locale } = prefs();
	const dates = datesOf(queryOf(params.get('query') ?? ''));
	const page = Number(params.get('page')) || 1;
	const [startAt, endAt] = params.get('span')?.split(':') ?? [dates.asked.startAt, dates.asked.endAt];
	const { data, count } = await ask(
		notesRoute,
		{ websiteId: params.get('website') ?? '' },
		{ page, pageSize: SIZE, ...(params.has('all') ? {} : { startAt, endAt }) },
		shareToken,
	);
	const pages = Math.ceil(count / SIZE);
	return {
		rows: data.map(({ id, date, note, allDay }: any) => {
			const when = dates.fromUtc(new Date(date));
			const [, from = '', to = ''] = getAnnotationDateRangeValue(when, allDay).split(':');
			return {
				id,
				text: note,
				date: formatDate(when, allDay === false ? 'PP p' : 'PP', locale),
				day: formatDate(when, 'yyyy-MM-dd'),
				opens: rangeValue(new Date(+from), new Date(+to)),
			};
		}),
		records: count > SIZE ? t('label.number-of-records', { x: count.toLocaleString() }) : '',
		pages: t('label.page-of', { current: String(page), total: String(pages) }),
		last: page >= pages,
	};
}
