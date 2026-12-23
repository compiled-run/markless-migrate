// /websites/:websiteId/utm: views by what a campaign's links carried.
import { GET as utmRoute } from '@/app/api/websites/[websiteId]/utm/metrics/route';
import { UTM_PARAMS } from '@/lib/constants';
import { sectionOf } from '../section.ts';
import { plainRows, slicesOf, withShares } from '../slices.ts';
import { loadControls, loadHeader } from './overview.ts';

export async function loadUtm(
	websiteId: string,
	home: string,
	search: string,
	{ shareToken, canFilter }: { shareToken?: string; canFilter?: boolean } = {},
) {
	const section = sectionOf(websiteId, `${home}/utm`, search, shareToken);
	const [header, controls, ...lists] = await Promise.all([
		loadHeader(websiteId, home, shareToken),
		loadControls(websiteId, section.query, section.dates, { canFilter, shareToken }),
		...UTM_PARAMS.map((type) =>
			section.get<{ utm: string; views: number }[]>(utmRoute, { ...section.asked, type }),
		),
	]);
	return {
		header,
		controls,
		kinds: UTM_PARAMS.map((type, i) => {
			const counted = lists[i]!.map(({ utm, views }) => ({ label: utm, count: Number(views) }));
			return {
				key: type,
				title: type.replace(/^utm_/, ''),
				rows: plainRows(withShares(counted)),
				slices: slicesOf(counted),
			};
		}),
	};
}
export type UtmView = Awaited<ReturnType<typeof loadUtm>>;
