// The rows of the original's MetricsTable, ready to show: the words, the picture beside them, the address a press goes to.
import { GROUPED_DOMAINS } from '@/lib/constants';
import { percentFilter } from '@/lib/filters';
import { decodePunycodeDomain, formatLongNumber } from '@/lib/format';
import { t } from '../lib/i18n.ts';
import type { ListQuery } from './lists.ts';
import { cityName, isUnknown, label, languageName, nameOf, regionName } from './names.ts';
import { favicon } from './pages/websites.ts';

export type MetricRow = {
	readonly key: string;
	readonly text: string;
	/** '' for a row that filters nothing. */
	readonly href: string;
	readonly icon: string;
	readonly glyph: '' | 'help' | 'share' | 'none';
	readonly look: '' | 'bold' | 'muted';
	readonly external: string;
	readonly count: number;
	readonly shown: string;
	readonly percent: number;
	/** How a count is written while it moves, where it is not a plain number. */
	readonly kind?: string;
	readonly unit?: string;
	/** Against the range before, on the comparing page. */
	readonly change?: { readonly text: string; readonly look: 'good' | 'bad'; readonly way: 'up' | 'down' | '' };
};

const ICONS = ['browser', 'os', 'device', 'country'];
const image = (type: string, value: string) => `/images/${type}/${value.replace(/[ ./]/g, '-').toLowerCase()}.png`;

export type Place = { readonly path: string; readonly query: ListQuery; readonly allowFilter?: boolean };

/** What the original's MetricLabel shows for one value of one kind. */
export function metricLabel(
	type: string,
	value: string,
	more: { country?: string; domain?: string },
	{ path, query, allowFilter = true }: Place,
): Omit<MetricRow, 'count' | 'shown' | 'percent'> {
	const unknown = isUnknown(value);
	const place = type === 'city' || type === 'region';
	const to = type === 'entry' || type === 'exit' ? 'path' : type;
	const active = query[to] !== undefined;
	const selected = query[to] === value;
	const row = {
		key: `${value ?? ''} ${more.country ?? ''}`,
		href: '',
		icon: '',
		glyph: '' as MetricRow['glyph'],
		look: '' as MetricRow['look'],
		external: '',
	};
	const link = () =>
		value && allowFilter
			? `${path}?${new URLSearchParams({ ...(query as Record<string, string>), [to]: `eq.${value}` })}`
			: '';
	const look = active ? (selected ? 'bold' : 'muted') : '';
	const words = (text: string) => (value && !(unknown && (place || ICONS.includes(type))) ? text : `(${text})`);
	if (type === 'channel') return { ...row, text: label(value) };
	if (type === 'fullPath') return { ...row, text: value || `(${t('label.unknown')})` };
	if (type === 'language')
		return { ...row, text: unknown ? `(${t('label.unknown')})` : languageName(value) || `(${t('label.unknown')})` };
	if (type === 'domain') {
		const name = (GROUPED_DOMAINS as readonly { domain: string; name: string }[]).find(
			(one) => one.domain === value,
		)?.name;
		return {
			...row,
			text: value === 'Other' ? `(${t('label.other')})` : (name ?? ''),
			icon: name ? favicon(value) : '',
		};
	}
	if (type === 'referrer')
		return {
			...row,
			text: value ? decodePunycodeDomain(value)! : t('label.direct'),
			href: link(),
			look,
			icon: value ? favicon(value) : '',
			glyph: value ? '' : 'share',
			external: value ? `https://${value}` : '',
		};
	if (ICONS.includes(type)) {
		const text = unknown ? t('label.unknown') : nameOf(value, type);
		const nameless = unknown || (type !== 'country' && text === t('label.unknown'));
		return {
			...row,
			text: nameless ? `(${t('label.unknown')})` : text,
			href: nameless ? '' : link(),
			look,
			icon: unknown ? '' : image(type, value),
			glyph: unknown ? 'help' : '',
		};
	}
	if (place)
		return {
			...row,
			text: words(
				unknown
					? t('label.unknown')
					: type === 'city'
						? cityName(value, more.country)
						: regionName(value, more.country),
			),
			href: unknown ? '' : link(),
			look,
			icon: unknown || isUnknown(more.country) ? '' : image('country', more.country!),
			glyph: unknown || isUnknown(more.country) ? 'help' : '',
		};
	const host = more.domain ?? '';
	return {
		...row,
		text: words(value || t('label.unknown')),
		href: link(),
		look,
		external: value && host ? `${host.startsWith('http') ? host : `https://${host}`}${value}` : '',
	};
}

export function metricRows(type: string, data: readonly any[], place: Place): MetricRow[] {
	return percentFilter(data as any[]).map(({ x, y, z, ...more }: any) => ({
		...metricLabel(type, x, more, place),
		count: Number(y),
		shown: formatLongNumber(y),
		percent: z,
	}));
}
