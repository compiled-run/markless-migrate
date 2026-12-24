// /websites/:websiteId/breakdown: the numbers for every combination of the chosen fields.
import { GET as breakdownRoute } from '@/app/api/websites/[websiteId]/breakdown/route';
import { formatShortTime } from '@/lib/format';
import { t } from '../../lib/i18n.ts';
import { fieldTitle } from '../../lib/fields.ts';
import { nameOf } from '../names.ts';
import { prefs } from '../prefs.ts';
import { sectionOf, type Section } from '../section.ts';
import { loadControls } from './overview.ts';

export type BreakdownPart = {
	readonly fields: string;
	/** The widths of the columns. */ readonly template: string;
	readonly heads: readonly { readonly key: string; readonly text: string; readonly end: boolean }[];
	readonly rows: readonly {
		readonly key: string;
		readonly cells: readonly { readonly key: string; readonly text: string; readonly end: boolean }[];
	}[];
	/** The answer as the file for a spreadsheet holds it. */ readonly sheet: readonly (readonly (string | number)[])[];
};
const FIRST = 'path';

/** `fields` are names with commas between them. */
export async function breakdownPart(section: Section, fields: string): Promise<BreakdownPart> {
	const chosen = fields.split(',').filter(Boolean);
	const data = chosen.length
		? await section.get<any[]>(breakdownRoute, { ...section.asked, fields: JSON.stringify(chosen) })
		: [];
	const { locale } = prefs();
	// Some counts come as text, which the original shows as it is
	const number = (value: number | string) => value?.toLocaleString(locale);
	const words = (key: string) => t(`label.${key}`);
	const names = chosen.map((key) => ({ key, text: fieldTitle(key), end: false }));
	const numbers = [
		['visitors', 'visitors'],
		['visits', 'visits'],
		['views', 'views'],
		['bounce', 'bounce-rate'],
		['duration', 'visit-duration'],
	].map(([key, label]) => ({ key: `n:${key}`, text: words(label!), end: true }));
	const end = (key: string, text: unknown) => ({ key: `n:${key}`, text: String(text ?? ''), end: true });
	const rows = data.map((row, i) => ({
		key: String(i),
		cells: [
			...chosen.map((key) => ({ key, text: nameOf(row[key], key, row.country), end: false })),
			end('visitors', number(row.visitors)),
			end('visits', number(row.visits)),
			end('views', number(row.views)),
			end('bounce', `${Math.round((Math.min(row.visits, row.bounces) / row.visits) * 100)}%`),
			end(
				'duration',
				`${row.totaltime / row.visits < 0 ? '-' : ''}${formatShortTime(Math.abs(~~(row.totaltime / row.visits)), ['m', 's'], ' ')}`,
			),
		],
	}));
	const heads = Object.keys(data[0] ?? {});
	return {
		fields,
		template: `${'minmax(120px, 1fr) '.repeat(chosen.length)}repeat(${numbers.length}, 120px)`,
		heads: [...names, ...numbers],
		rows,
		sheet: data.length ? [heads, ...data.map((row) => heads.map((key) => row[key] ?? ''))] : [],
	};
}

export async function loadBreakdown(
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/breakdown`, search, shareToken);
	const [controls, part] = await Promise.all([
		loadControls(websiteId, section.query, section.dates, { canFilter, shareToken }),
		breakdownPart(section, FIRST),
	]);
	return { site: { id: websiteId, href: home }, controls, part };
}
export type BreakdownView = Awaited<ReturnType<typeof loadBreakdown>>;
