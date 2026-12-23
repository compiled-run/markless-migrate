// What a page's address narrows its numbers to (the original's useFilterParameters, useFilters, useFields, FilterBar).
import { FILTER_COLUMNS } from '@/lib/constants';
import {
	isSearchOperator,
	parseSessionPropertyFilters,
	parseUniversalEventPropertyFilters,
	serializeSessionPropertyFilters,
	serializeUniversalEventPropertyFilters,
} from '@/lib/params';
import { fieldTitle, operatorText, type Row } from '../lib/fields.ts';
import type { ListQuery } from './lists.ts';
import { label, nameOf } from './names.ts';

const base = (key: string) => key.replace(/\d+$/, '');
const isColumn = (key: string) => base(key) in FILTER_COLUMNS;

/** The part of the address every number on the page is asked with. */
export function filterQuery(query: ListQuery, { events = false } = {}): Record<string, string | undefined> {
	const kept = Object.entries(query).filter(
		([key]) => isColumn(key) || /^spf\d+$/.test(key) || (events && /^epf\d+$/.test(key)),
	);
	const { search, segment, cohort, excludeBounce, match } = query;
	return { ...Object.fromEntries(kept), search, segment, cohort, excludeBounce, match };
}

export type PropertyRow = {
	readonly propertyName: string;
	readonly dataType: number;
	readonly operator: string;
	readonly value: string;
};

const without = (query: ListQuery, drop: (key: string) => boolean, add: Record<string, string> = {}): string => {
	const left = Object.entries(query).filter(([key, value]) => value !== undefined && !drop(key)) as [
		string,
		string,
	][];
	return new URLSearchParams([...left, ...Object.entries(add)]).toString();
};

const split = (operator: string, value: string) => (isSearchOperator(operator) || !value ? [value] : value.split(','));

/** Saved or addressed filters as the rows a filter form edits. */
export const rowsOf = (
	list: readonly { name: string; operator: string; value: string | readonly string[] }[] = [],
): Row[] =>
	list.map(({ name, operator, value }, id) => {
		const values = typeof value === 'string' ? split(operator, value) : value;
		return {
			id,
			source: 'field',
			name,
			title: fieldTitle(name),
			operator,
			values,
			texts: isSearchOperator(operator) ? values : values.map((one) => nameOf(one, name)),
		};
	});
export const propertyRowsOf = (source: 'event' | 'session', list: readonly PropertyRow[] = []): Row[] =>
	list.map(({ propertyName, dataType, operator, value }, id) => {
		const values = split(operator, value);
		return {
			id: id + (source === 'event' ? 100 : 200),
			source,
			name: propertyName,
			title: propertyName,
			operator,
			values,
			texts: values,
			dataType,
		};
	});

/** The filters in the address: as chips above the page, and as the rows its filter form starts with. */
export function filtersOf(query: ListQuery, { events = false, named = '' }: { events?: boolean; named?: string } = {}) {
	const rows = Object.entries(query)
		.filter(([key]) => isColumn(key))
		.map(([key, raw = '']) => {
			const [, operator, value] = raw.match(/^([a-z]+)\.(.*)/) ?? [undefined, 'eq', raw];
			return { key, name: base(key), operator: operator!, value: value! };
		});
	const eventRows = events ? parseUniversalEventPropertyFilters(query) : [];
	const sessionRows = parseSessionPropertyFilters(query);
	const property = (
		list: readonly PropertyRow[],
		prefix: string,
		title: string,
		write: (rows: any) => Record<string, string>,
	) =>
		list.map((row, index) => ({
			key: `${prefix}${index}`,
			raw: query[`${prefix}${index}`] ?? '',
			label: `${title}: ${row.propertyName}`,
			operator: operatorText(row.operator),
			value: row.value,
			without: without(
				query,
				(key) => new RegExp(`^${prefix}\\d+$`).test(key),
				write(list.filter((_, i) => i !== index)),
			),
		}));
	const saved = (kind: 'segment' | 'cohort') =>
		query[kind]
			? [
					{
						key: kind,
						raw: query[kind]!,
						label: label(kind),
						operator: operatorText('eq'),
						value: named || query[kind]!,
						without: without(query, (key) => key === kind),
					},
				]
			: [];
	const chips = [
		...saved('segment'),
		...saved('cohort'),
		...rows.map(({ key, name, operator, value }) => ({
			key,
			raw: query[key] ?? '',
			label: fieldTitle(name),
			operator: operatorText(operator),
			value: isSearchOperator(operator)
				? value
				: value
						.split(',')
						.map((one) => nameOf(one, name))
						.join(', '),
			without: without(query, (one) => one === key),
		})),
		...property(eventRows, 'epf', label('eventProperties'), serializeUniversalEventPropertyFilters),
		...property(sessionRows, 'spf', label('sessionData'), serializeSessionPropertyFilters),
	];
	return {
		chips,
		/** The address's own names for the fields, which a new set of filters replaces. */
		keys: rows.map(({ key }) => key).join(' '),
		rows: [...rowsOf(rows), ...propertyRowsOf('event', eventRows), ...propertyRowsOf('session', sessionRows)],
		segment: query.segment ?? '',
		cohort: query.cohort ?? '',
		match: query.match ?? 'all',
		excludeBounce: query.excludeBounce === 'true',
		canSave: rows.length + sessionRows.length > 0 && !eventRows.length && !query.segment && !query.cohort,
	};
}
export type FiltersView = ReturnType<typeof filtersOf>;
export type Chip = FiltersView['chips'][number];
