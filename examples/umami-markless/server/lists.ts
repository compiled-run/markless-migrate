// What every list page shows around its rows, and how dates are written in them.
import { formatDistanceToNow } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { getDateLocale } from '@/lib/lang';
import { t } from '../lib/i18n.ts';
import { prefs } from './prefs.ts';

export type PagerView = {
	readonly records: string;
	readonly pages: string;
	readonly page: number;
	readonly first: boolean;
	readonly last: boolean;
};
export type ListQuery = {
	readonly search?: string;
	readonly page?: string;
	readonly orderBy?: string;
	readonly sortDescending?: string;
} & Record<string, string | undefined>;

export const queryOf = (search: string): ListQuery => Object.fromEntries(new URLSearchParams(search));

export function pager({
	count,
	page,
	pageSize,
	isCapped,
}: {
	count: number;
	page: number;
	pageSize: number;
	isCapped?: boolean;
}): PagerView {
	const last = Math.ceil(count / pageSize);
	return {
		records: last
			? t('label.number-of-records', {
					x: isCapped ? '10,000+' : count.toLocaleString(`${prefs().locale}-u-nu-latn`),
				})
			: '',
		pages:
			last > 1 || isCapped
				? t('label.page-of', { current: page.toLocaleString(), total: last.toLocaleString() })
				: '',
		page,
		first: page <= 1,
		last: page >= last,
	};
}

/** `asc` or `desc` for the column the list is sorted by, else ''. */
export const sortedBy = (query: ListQuery, key: string): string =>
	query.orderBy !== key ? '' : query.sortDescending === 'true' ? 'desc' : 'asc';

export function when(value: string | Date): { readonly text: string; readonly title: string } {
	const { locale, timezone } = prefs();
	const date = new Date(value);
	const dates = { locale: getDateLocale(locale) };
	return {
		text: formatDistanceToNow(date, { addSuffix: true, ...dates }),
		title: formatInTimeZone(date, timezone, 'PPPpp', dates),
	};
}
