// The values a filter form offers for one field or property, as the original asks for them, with the words to show.
import { endOfDay, subMonths } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { GET as eventFieldsRoute } from '@/app/api/websites/[websiteId]/event-data/fields/route';
import { GET as eventValuesRoute } from '@/app/api/websites/[websiteId]/event-data/values/route';
import { GET as sessionFieldsRoute } from '@/app/api/websites/[websiteId]/session-data/properties/route';
import { GET as sessionValuesRoute } from '@/app/api/websites/[websiteId]/session-data/values/route';
import { GET as segmentsRoute } from '@/app/api/websites/[websiteId]/segments/route';
import { GET as valuesRoute } from '@/app/api/websites/[websiteId]/values/route';
import { serializePropertyFilters } from '@/lib/params';
import { ask } from '../ask.ts';
import { datesOf } from '../dates.ts';
import { errorValues } from './errors.ts';
import { filterQuery } from '../filters.ts';
import { queryOf } from '../lists.ts';
import { codesOf, nameOf } from '../names.ts';
import { prefs } from '../prefs.ts';

export type Offered = { readonly value: string; readonly text: string; readonly dataType?: number };

export async function loadValues(params: URLSearchParams, shareToken?: string): Promise<Offered[]> {
	const {
		website: websiteId = '',
		of = '',
		name = '',
		dataType,
		find = '',
		path = '',
		query: raw = '',
		event = '',
		scope = '',
		others = '',
		months = '',
	} = Object.fromEntries(params) as Record<string, string | undefined>;
	const query = queryOf(raw);
	if (of === 'segment' || of === 'cohort') {
		const { data } = await ask(segmentsRoute, { websiteId }, { type: of }, shareToken);
		return data.map(({ id, name }: any) => ({ value: id, text: name }));
	}
	if (of === 'field') {
		const { timezone } = prefs();
		const today = endOfDay(toZonedTime(new Date(), timezone));
		const search =
			find && (name === 'country' || name === 'region')
				? codesOf(name, find).slice(0, 5).join(',') || find
				: find;
		const rows = await ask(
			valuesRoute,
			{ websiteId },
			{
				type: name,
				startAt: +fromZonedTime(subMonths(today, 6), timezone),
				endAt: +fromZonedTime(today, timezone),
				search,
			},
			shareToken,
		);
		return rows.filter(({ value }: any) => value).map(({ value }: any) => ({ value, text: nameOf(value, name) }));
	}
	if (of === 'error')
		return (await errorValues(websiteId, query, event, name, find, shareToken)).map((value) => ({
			value,
			text: value,
		}));
	if (of === 'value') {
		// The pages or events of the page's own range, for a step of a report
		const { startAt, endAt } = datesOf(query).asked;
		const lists = await Promise.all(
			name
				.split(',')
				.map((type) =>
					ask<{ value: string }[]>(
						valuesRoute,
						{ websiteId },
						{ type, startAt, endAt, search: find },
						shareToken,
					),
				),
		);
		return [
			...new Set(
				lists
					.flat()
					.map(({ value }) => value)
					.filter(Boolean),
			),
		].map((value) => ({ value, text: value }));
	}
	const asked = {
		...(months
			? { startAt: +subMonths(endOfDay(new Date()), Number(months)), endAt: +endOfDay(new Date()) }
			: datesOf(query).asked),
		...filterQuery(query, { events: path.endsWith('/events') }),
		search: undefined,
		...(event && { eventName: event }),
		...(others && serializePropertyFilters(JSON.parse(others))),
	};
	if (of === 'event-fields' || of === 'session-fields') {
		const rows = await ask(
			of === 'event-fields' ? eventFieldsRoute : sessionFieldsRoute,
			{ websiteId },
			{ ...asked, ...(scope && { propertyName: scope }) },
			shareToken,
		);
		// A property can be stored under several types; the first is the commonest
		return [
			...new Map<string, Offered>(
				rows
					.toReversed()
					.map(({ propertyName, dataType }: any) => [
						propertyName,
						{ value: propertyName, text: propertyName, dataType: dataType ?? 1 },
					]),
			).values(),
		].toReversed();
	}
	const rows = await ask(
		of === 'event' ? eventValuesRoute : sessionValuesRoute,
		{ websiteId },
		{ ...asked, propertyName: name, dataType },
		shareToken,
	);
	return rows
		.map(({ value }: any) => ({ value: String(value), text: String(value) }))
		.filter(({ text }: Offered) => !find || text.toLowerCase().includes(find.toLowerCase()));
}
