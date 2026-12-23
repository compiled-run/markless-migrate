// /websites/:websiteId/segments and /cohorts: filters kept under a name. A cohort is those who once did one thing in a range.
import { GET as segmentsRoute } from '@/app/api/websites/[websiteId]/segments/route';
import type { Row } from '../../lib/fields.ts';
import { t } from '../../lib/i18n.ts';
import { dateControl, datesOf, spanText } from '../dates.ts';
import { propertyRowsOf, rowsOf } from '../filters.ts';
import { gridOf } from '../grid.ts';
import { when } from '../lists.ts';
import { prefs } from '../prefs.ts';
import { sectionOf } from '../section.ts';
import { loadHeader } from './overview.ts';

export type Kind = 'segment' | 'cohort';
export type Saved = {
	readonly id: string;
	readonly name: string;
	readonly rows: readonly Row[];
	readonly match: string;
	readonly type: string;
	readonly value: string;
	readonly date: string;
	readonly dateText: string;
};

export async function loadSaved(kind: Kind, websiteId: string, home: string, search: string) {
	const section = sectionOf(websiteId, `${home}/${kind}s`, search);
	const { search: find, page, pageSize } = section.query;
	const [header, list] = await Promise.all([
		loadHeader(websiteId, home),
		section.get(segmentsRoute, { type: kind, search: find, page, pageSize }),
	]);
	const { locale } = prefs();
	const textOf = (date: string) => {
		const { startDate, endDate, isCustom } = datesOf({ date });
		return isCustom ? spanText(startDate, endDate, locale) : '';
	};
	return {
		kind,
		header,
		date: dateControl(datesOf({ date: '30day' }), { date: '30day' }, undefined),
		saved: list.data.map(({ id, name, parameters }: any): Saved => {
			const { filters, sessionPropertyFilters, match = 'all', dateRange = '30day', action } = parameters ?? {};
			return {
				id,
				name,
				rows: [...rowsOf(filters), ...propertyRowsOf('session', sessionPropertyFilters)],
				match,
				type: action?.type ?? 'path',
				value: action?.value ?? '',
				date: dateRange,
				dateText: kind === 'cohort' ? textOf(dateRange) : '',
			};
		}),
		grid: gridOf(
			list,
			[
				{ key: 'name', label: t('label.name') },
				{ key: 'created', label: t('label.created') },
			],
			({ id, name, createdAt }) => ({
				name: { text: name, href: `${home}?${kind}=${id}` },
				created: when(createdAt),
			}),
			{
				query: section.query,
				canSearch: true,
				actions: () => ({ edit: t('label.edit'), remove: t('label.delete') }),
				actionWidth: '100px',
			},
		),
	};
}
export type SavedView = Awaited<ReturnType<typeof loadSaved>>;
