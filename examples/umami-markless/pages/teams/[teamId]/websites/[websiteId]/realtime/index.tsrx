// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/realtime/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody, PageWait } from '#components/page.tsrx';
import { SessionDialog } from '#components/session-dialog.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Realtime } from '#components/website/realtime.tsrx';
import { t } from '#lib/i18n.ts';
import { pageSearch } from '#lib/page-search.ts';
import { loadHeader } from '#server/pages/overview.ts';
import { loadRealtime } from '#server/pages/realtime.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/realtime: the last half hour, kept fresh. */
export default function RealtimePage({ params, url }: PageProps<{ websiteId: string; teamId?: string }>) @{
	const search = computed(() => pageSearch(url.search));
	const session = computed(() => url.searchParams.get('session') ?? '');
	const websiteId = params.websiteId;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(`${base}/realtime`, search));
	const header = computed(async () => loadHeader(websiteId, base));
	const first = computed(async () => {
		const { domain } = await loadHeader(websiteId, base);
		return loadRealtime(websiteId, domain);
	});
	@try {
		<Shell shell={shell} search={search}>
			<title>{`${header.name} | Umami`}</title>
			<PageBody>
				<WebsiteHeader header={header} />
				@try {
					<Realtime first={first} websiteId={websiteId} domain={header.domain} />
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
