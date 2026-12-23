// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/replays/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody, PageWait } from '#components/page.tsrx';
import { SessionDialog } from '#components/session-dialog.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Replays } from '#components/website/replays.tsrx';
import { t } from '#lib/i18n.ts';
import { pageSearch } from '#lib/page-search.ts';
import { loadReplays } from '#server/pages/replays.ts';
import { loadHeader } from '#server/pages/overview.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/replays, and the same under a team. */
export default function WebsiteReplays({ params, url }: PageProps<{ websiteId: string; teamId?: string }>) @{
	const search = computed(() => pageSearch(url.search));
	const session = computed(() => url.searchParams.get('session') ?? '');
	const replay = computed(() => url.searchParams.get('replay') ?? '');
	const websiteId = params.websiteId;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(`${base}/replays`, search));
	const header = computed(async () => loadHeader(websiteId, base));
	const view = computed(async () => loadReplays(websiteId, base, search));
	@try {
		<Shell shell={shell}>
			<title>{`${header.name} | Umami`}</title>
			<PageBody>
				<WebsiteHeader header={header} />
				@try {
					<Replays view={view} search={search} replay={replay} />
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
