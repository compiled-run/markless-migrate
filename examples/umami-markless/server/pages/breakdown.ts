// /websites/:websiteId/breakdown: the numbers for every combination of the chosen fields.
import { GET as breakdownRoute } from '@/app/api/websites/[websiteId]/breakdown/route';
import { formatShortTime } from '@/lib/format';
import { t } from '../../lib/i18n.ts';
import { fieldTitle } from '../../lib/fields.ts';
import { gridOf, type GridView } from '../grid.ts';
import { nameOf } from '../names.ts';
import { prefs } from '../prefs.ts';
import { sectionOf, type Section } from '../section.ts';
import { loadControls, loadHeader } from './overview.ts';

export type BreakdownPart = {
	readonly fields: string;
	readonly grid: GridView;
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
	const grid = gridOf(
		{ data: data.map((row, i) => ({ ...row, id: i })) },
		[
			...chosen.map((key) => ({ key, label: fieldTitle(key), width: 'minmax(120px, 1fr)' })),
			...[
				['visitors', 'visitors'],
				['visits', 'visits'],
				['views', 'views'],
				['bounce', 'bounce-rate'],
				['duration', 'visit-duration'],
			].map(([key, label]) => ({ key: `n:${key}`, label: words(label!), width: '120px', end: true })),
		],
		(row) => ({
			...Object.fromEntries(chosen.map((key) => [key, nameOf(row[key], key, row.country)])),
			'n:visitors': number(row.visitors),
			'n:visits': number(row.visits),
			'n:views': number(row.views),
			'n:bounce': `${Math.round((Math.min(row.visits, row.bounces) / row.visits) * 100)}%`,
			'n:duration': `${row.totaltime / row.visits < 0 ? '-' : ''}${formatShortTime(Math.abs(~~(row.totaltime / row.visits)), ['m', 's'], ' ')}`,
		}),
	);
	const heads = Object.keys(data[0] ?? {});
	return {
		fields,
		grid,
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
	const [header, controls, part] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, section.query, section.dates, { canFilter, shareToken }),
		breakdownPart(section, FIRST),
	]);
	return { header, controls, part };
}
export type BreakdownView = Awaited<ReturnType<typeof loadBreakdown>>;
