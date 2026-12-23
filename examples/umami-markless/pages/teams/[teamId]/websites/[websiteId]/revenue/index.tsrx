// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/revenue/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody, PageWait } from '#components/page.tsrx';
import { SessionDialog } from '#components/session-dialog.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Revenue } from '#components/website/revenue.tsrx';
import { t } from '#lib/i18n.ts';
import { pageSearch } from '#lib/page-search.ts';
import { loadRevenue } from '#server/pages/revenue.ts';
import { loadHeader } from '#server/pages/overview.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/revenue, and the same under a team. */
export default function WebsiteRevenue({ params, url }: PageProps<{ websiteId: string; teamId?: string }>) @{
	const search = computed(() => pageSearch(url.search));
	const session = computed(() => url.searchParams.get('session') ?? '');
	const websiteId = params.websiteId;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(`${base}/revenue`, search));
	const header = computed(async () => loadHeader(websiteId, base));
	const view = computed(async () => loadRevenue(websiteId, base, search));
	@try {
		<Shell shell={shell}>
			<title>{`${header.name} | Umami`}</title>
			<PageBody>
				<WebsiteHeader header={header} />
				@try {
					<Revenue view={view} search={search} />
				} @pending {
					<PageWait />
				} @catch {
					<p role="alert" class="p-6">{t('message.error')}</p>
				}
			</PageBody>
			<SessionDialog session={session} website={websiteId} search={search} />
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
