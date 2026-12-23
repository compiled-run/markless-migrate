// The words the original shows for what the database stores as codes: countries, regions, languages, browsers, systems.
import { labels } from './labels.ts';
import { BROWSERS, OS_NAMES } from '@/lib/constants';
import regionsText from '../public/iso-3166-2.json?raw';
import { t } from '../lib/i18n.ts';
import { prefs } from './prefs.ts';

type Names = Readonly<Record<string, string>>;
const files = import.meta.glob(['../public/intl/country/*.json', '../public/intl/language/*.json'], {
	eager: true,
	query: '?raw',
	import: 'default',
}) as Names;
const parsed = new Map<string, Names>();
const regions: Names = JSON.parse(regionsText as unknown as string);

function names(kind: 'country' | 'language'): Names {
	const { locale } = prefs();
	const key = `../public/intl/${kind}/${locale}.json`;
	const path = key in files ? key : `../public/intl/${kind}/en-US.json`;
	let found = parsed.get(path);
	if (!found) parsed.set(path, (found = JSON.parse(files[path]!) as Names));
	return found;
}

export const isUnknown = (value: unknown): boolean =>
	!value || (typeof value === 'string' && value.toLowerCase() === 'unknown');
export const label = (key: string): string => (key in labels ? t((labels as Names)[key]!) : key);
export const countryName = (code: string): string => (code ? (names('country')[code] ?? code) : t('label.unknown'));
export const cityName = (city: string, country = ''): string =>
	names('country')[country] ? `${city}, ${names('country')[country]}` : city;
export const languageName = (code: string): string => names('language')[code?.split('-')[0] ?? ''] ?? code;

export function regionName(region: string, country = ''): string {
	const code = region.includes('-') || !country ? region : `${country}-${region}`;
	return regions[code] ? `${regions[code]}, ${names('country')[country || code.split('-')[0]!]}` : code;
}

/** A stored value as the original writes it. */
export function nameOf(value: string, type: string, country?: string): string {
	switch (type) {
		case 'os':
			return value ? ((OS_NAMES as Names)[value] ?? value) : t('label.unknown');
		case 'browser':
			return !value || value === 'browser' ? t('label.unknown') : ((BROWSERS as Names)[value] ?? value);
		case 'device':
			return value ? label(value) : t('label.unknown');
		case 'country':
			return countryName(value);
		case 'region':
			return regionName(value ?? '', country);
		case 'city':
			return cityName(value, country);
		case 'language':
			return languageName(value);
		default:
			return value;
	}
}

/** The codes of the countries or regions whose name holds the typed text. */
export function codesOf(type: 'country' | 'region', text: string): string[] {
	const wanted = text.toLowerCase();
	return Object.entries(type === 'country' ? names('country') : regions)
		.filter(([, name]) => name.toLowerCase().includes(wanted))
		.map(([code]) => code);
}
