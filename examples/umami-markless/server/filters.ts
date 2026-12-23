// What a page's address narrows its numbers to (the original's useFilterParameters, useFilters, useFields, FilterBar).
import { FILTER_COLUMNS, OPERATORS } from '@/lib/constants';
import { isSearchOperator, parseSessionPropertyFilters, parseUniversalEventPropertyFilters, serializeSessionPropertyFilters, serializeUniversalEventPropertyFilters } from '@/lib/params';
import { t } from '../lib/i18n.ts';
import type { ListQuery } from './lists.ts';
import { label, nameOf } from './names.ts';

const base = (key: string) => key.replace(/\d+$/, '');
const isColumn = (key: string) => base(key) in FILTER_COLUMNS;

/** The part of the address every number on the page is asked with. */
export function filterQuery(query: ListQuery, { events = false } = {}): Record<string, string | undefined> {
	const kept = Object.entries(query).filter(([key]) => isColumn(key) || /^spf\d+$/.test(key) || (events && /^epf\d+$/.test(key)));
	const { search, segment, cohort, excludeBounce, match } = query;
	return { ...Object.fromEntries(kept), search, segment, cohort, excludeBounce, match };
}

const FIELDS: readonly (readonly [name: string, group: string, label: string, full?: string])[] = [
	['path', 'url', 'path'],
	['query', 'url', 'query'],
	['title', 'url', 'pageTitle'],
	['referrer', 'sources', 'referrer'],
	['country', 'location', 'country'],
	['region', 'location', 'region'],
	['city', 'location', 'city'],
	['browser', 'environment', 'browser'],
	['os', 'environment', 'os'],
	['device', 'environment', 'device'],
	['utmSource', 'utm', 'source', 'utmSource'],
	['utmMedium', 'utm', 'medium', 'utmMedium'],
	['utmCampaign', 'utm', 'campaign', 'utmCampaign'],
	['utmContent', 'utm', 'content', 'utmContent'],
	['utmTerm', 'utm', 'term', 'utmTerm'],
	['hostname', 'other', 'hostname'],
	['distinctId', 'other', 'distinctId'],
	['tag', 'other', 'tag'],
	['event', 'other', 'event'],
];

export type FieldGroup = { readonly label: string; readonly fields: readonly { readonly name: string; readonly text: string; readonly label: string }[] };

export function fieldGroups(without: readonly string[]): FieldGroup[] {
	return ['url', 'sources', 'location', 'environment', 'utm', 'other']
		.map((group) => ({
			label: label(group),
			fields: FIELDS.filter(([name, of]) => of === group && !without.includes(name)).map(([name, , text, full]) => ({ name, text: label(text), label: label(full ?? text) })),
		}))
		.filter((group) => group.fields.length > 0);
}

export const operatorLabels = (): Record<string, string> => ({
	[OPERATORS.equals]: label('is'),
	[OPERATORS.notEquals]: label('isNot'),
	[OPERATORS.contains]: label('contains'),
	[OPERATORS.doesNotContain]: label('doesNotContain'),
	[OPERATORS.regex]: label('regexMatch'),
	[OPERATORS.notRegex]: label('regexNotMatch'),
	[OPERATORS.set]: label('isSet'),
	[OPERATORS.notSet]: label('isNotSet'),
	[OPERATORS.true]: label('true'),
	[OPERATORS.false]: label('false'),
	[OPERATORS.greaterThan]: label('greaterThan'),
	[OPERATORS.lessThan]: label('lessThan'),
	[OPERATORS.greaterThanEquals]: label('greaterThanEquals'),
	[OPERATORS.lessThanEquals]: label('lessThanEquals'),
	[OPERATORS.before]: label('before'),
	[OPERATORS.after]: label('after'),
});

export type PropertyRow = { readonly propertyName: string; readonly dataType: number; readonly operator: string; readonly value: string };
export type FilterRow = { readonly name: string; readonly operator: string; readonly value: string };

const without = (query: ListQuery, drop: (key: string) => boolean, add: Record<string, string> = {}): string => {
	const left = Object.entries(query).filter(([key, value]) => value !== undefined && !drop(key)) as [string, string][];
	return new URLSearchParams([...left, ...Object.entries(add)]).toString();
};

/** The filters in the address: as chips above the page, and as the rows its filter form starts with. */
export function filtersOf(query: ListQuery, { events = false, named = '' }: { events?: boolean; named?: string } = {}) {
	const operators = operatorLabels();
	const rows = Object.entries(query)
		.filter(([key]) => isColumn(key))
		.map(([key, raw = '']) => {
			const [, operator, value] = raw.match(/^([a-z]+)\.(.*)/) ?? [undefined, 'eq', raw];
			return { key, name: base(key), operator: operator!, value: value! };
		});
	const eventRows = events ? parseUniversalEventPropertyFilters(query) : [];
	const sessionRows = parseSessionPropertyFilters(query);
	const property = (list: readonly PropertyRow[], prefix: string, title: string, write: (rows: any) => Record<string, string>) =>
		list.map((row, index) => ({
			key: `${prefix}${index}`,
			label: `${title}: ${row.propertyName}`,
			operator: operators[row.operator] ?? row.operator,
			value: row.value,
			without: without(query, (key) => new RegExp(`^${prefix}\\d+$`).test(key), write(list.filter((_, i) => i !== index))),
		}));
	const saved = (kind: 'segment' | 'cohort') =>
		query[kind] ? [{ key: kind, label: label(kind), operator: operators.eq!, value: named || query[kind]!, without: without(query, (key) => key === kind) }] : [];
	const labels = new Map(FIELDS.map(([name, , text, full]) => [name, label(full ?? text)]));
	const chips = [
		...saved('segment'),
		...saved('cohort'),
		...rows.map(({ key, name, operator, value }) => ({
			key,
			label: labels.get(name) ?? label(name),
			operator: operators[operator] ?? operator,
			value: isSearchOperator(operator) ? value : value.split(',').map((one) => nameOf(one, name)).join(', '),
			without: without(query, (one) => one === key),
		})),
		...property(eventRows, 'epf', label('eventProperties'), serializeUniversalEventPropertyFilters),
		...property(sessionRows, 'spf', label('sessionData'), serializeSessionPropertyFilters),
	];
	return {
		chips,
		rows: rows.map(({ name, operator, value }): FilterRow => ({ name, operator, value })),
		eventRows: eventRows as readonly PropertyRow[],
		sessionRows: sessionRows as readonly PropertyRow[],
		segment: query.segment ?? '',
		cohort: query.cohort ?? '',
		match: query.match ?? 'all',
		excludeBounce: query.excludeBounce === 'true',
		canSave: rows.length + sessionRows.length > 0 && !eventRows.length && !query.segment && !query.cohort,
	};
}
export type FiltersView = ReturnType<typeof filtersOf>;
export type Chip = FiltersView['chips'][number];
