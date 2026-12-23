// What a page can be narrowed by, and how: the original's useFields, useFilters and property filters.
import { t } from './i18n.ts';
import { isoToday } from './calendar.ts';

export type Source = 'field' | 'event' | 'session';
export type Row = {
	readonly id: number;
	readonly source: Source;
	readonly name: string;
	readonly title: string;
	readonly operator: string;
	readonly values: readonly string[];
	readonly texts: readonly string[];
	/** Only for a property a site sends itself. */ readonly dataType?: number;
};
export type Editor = 'pick' | 'text' | 'number' | 'boolean' | 'date';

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
	['utmSource', 'utm', 'source', 'utm-source'],
	['utmMedium', 'utm', 'medium', 'utm-medium'],
	['utmCampaign', 'utm', 'campaign', 'utm-campaign'],
	['utmContent', 'utm', 'content', 'utm-content'],
	['utmTerm', 'utm', 'term', 'utm-term'],
	['hostname', 'other', 'hostname'],
	['distinctId', 'other', 'distinct-id'],
	['tag', 'other', 'tag'],
	['event', 'other', 'event'],
];

export const fieldTitle = (name: string): string => {
	const field = FIELDS.find(([one]) => one === name);
	return field ? t(`label.${field[3] ?? field[2]}`) : name;
};

export const isField = (key: string): boolean => FIELDS.some(([one]) => one === key.replace(/\d+$/, ''));

export const fieldGroups = (without: string) =>
	['url', 'sources', 'location', 'environment', 'utm', 'other']
		.map((group) => ({
			key: group,
			label: t(`label.${group}`),
			fields: FIELDS.filter(([name, of]) => of === group && !without.split(' ').includes(name)).map(
				([name, , label]) => ({ name, text: t(`label.${label}`) }),
			),
		}))
		.filter((group) => group.fields.length > 0);

/** What the filter form offers depends on the page it opens over (the original's WebsiteFilterButton and FilterEditForm). */
export function formOver(pathname: string): { without: string; bounce: boolean; events: boolean; only: boolean } {
	const only = pathname.includes('/pixels') || pathname.includes('/links');
	const without = only
		? 'path title hostname distinctId tag event'
		: pathname.includes('/performance')
			? 'referrer query event tag distinctId utmSource utmMedium utmCampaign utmContent utmTerm'
			: /\/(events|replays|heatmaps)$/.test(pathname)
				? ''
				: 'event';
	const bounce = /^((\/teams\/[^/]+)?\/websites|\/share)\/[^/]+$/.test(pathname);
	return { without, bounce, events: pathname.endsWith('/events'), only };
}

const OPERATORS: Readonly<Record<string, string>> = {
	eq: 'is',
	neq: 'is-not',
	c: 'contains',
	dnc: 'does-not-contain',
	re: 'regex-match',
	nre: 'regex-not-match',
	gt: 'greater-than',
	lt: 'less-than',
	gte: 'greater-than-equals',
	lte: 'less-than-equals',
	bf: 'before',
	af: 'after',
	s: 'is-set',
	ns: 'is-not-set',
	t: 'true',
	f: 'false',
};
export const operatorText = (operator: string): string =>
	OPERATORS[operator] ? t(`label.${OPERATORS[operator]}`) : operator;

/** A property's type, as the database numbers them. */
const TYPES = { number: 2, boolean: 3, date: 4, array: 5 };
const sets: Readonly<Record<string, readonly string[]>> = {
	text: ['eq', 'neq', 'c', 'dnc', 're', 'nre'],
	2: ['eq', 'neq', 'gt', 'lt', 'gte', 'lte'],
	3: ['eq', 'neq'],
	4: ['bf', 'af'],
	5: ['c', 'dnc'],
};
export const operatorsOf = (dataType?: number) =>
	(sets[String(dataType)] ?? sets.text!).map((value) => ({ value, label: operatorText(value) }));

export function editorOf({ dataType, operator }: Pick<Row, 'dataType' | 'operator'>): Editor {
	if (dataType === TYPES.number) return 'number';
	if (dataType === TYPES.boolean) return 'boolean';
	if (dataType === TYPES.date) return 'date';
	return operator === 'eq' || operator === 'neq' ? 'pick' : 'text';
}

let last = 1000;
export function newRow(source: Source, name: string, title: string, dataType?: number): Row {
	const values = dataType === TYPES.boolean ? ['true'] : dataType === TYPES.date ? [isoToday()] : [];
	return {
		id: ++last,
		source,
		name,
		title,
		operator: dataType === TYPES.date ? 'bf' : dataType === TYPES.array ? 'c' : 'eq',
		values,
		texts: values,
		dataType,
	};
}

/** Changing how a value is compared keeps it, unless it was picked from a list and now is typed (or the other way). */
export const withOperator = (row: Row, operator: string): Row =>
	editorOf({ ...row, operator }) === editorOf(row)
		? { ...row, operator }
		: { ...row, operator, values: [], texts: [] };

const filled = (rows: readonly Row[], source: Source) =>
	rows.filter((row) => row.source === source && row.values.join(''));

export function fieldParams(rows: readonly Row[]): Record<string, string> {
	const seen: Record<string, number> = {};
	return Object.fromEntries(
		filled(rows, 'field').map(({ name, operator, values }) => {
			const n = (seen[name] = (seen[name] ?? -1) + 1);
			return [n ? `${name}${n}` : name, `${operator}.${values.join(',')}`];
		}),
	);
}

export const propertyParams = (source: 'event' | 'session', rows: readonly Row[]): Record<string, string> =>
	Object.fromEntries(
		filled(rows, source).map(({ name, operator, values, dataType }, i) => [
			`${source === 'event' ? 'epf' : 'spf'}${i}`,
			`${dataType}.${operator}.${encodeURIComponent(name).replaceAll('.', '%2E')}.${values.join(',')}`,
		]),
	);

/** The rows as a saved segment keeps them. */
export const savedFields = (rows: readonly Row[]) =>
	filled(rows, 'field').map(({ name, operator, values }) => ({ name, operator, value: values.join(',') }));
export const savedProperties = (rows: readonly Row[], source: Source = 'session') =>
	filled(rows, source).map(({ name, operator, values, dataType }) => ({
		propertyName: name,
		dataType,
		operator,
		value: values.join(','),
	}));

export function toggled(row: Row, value: string, text: string): Row {
	const at = row.values.indexOf(value);
	if (at >= 0)
		return { ...row, values: row.values.filter((_, i) => i !== at), texts: row.texts.filter((_, i) => i !== at) };
	return { ...row, values: [...row.values.filter(Boolean), value], texts: [...row.texts.filter(Boolean), text] };
}
