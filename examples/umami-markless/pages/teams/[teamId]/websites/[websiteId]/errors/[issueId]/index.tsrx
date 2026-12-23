// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/errors/[issueId]/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody } from '#components/page.tsrx';
import { SessionDialog } from '#components/session-dialog.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { ErrorIssue } from '#components/website/errors.tsrx';
import { t } from '#lib/i18n.ts';
import { pageSearch } from '#lib/page-search.ts';
import { loadIssue } from '#server/pages/errors.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/errors/:issueId, and the same under a team. */
export default function WebsiteError({ params, url }: PageProps<{ websiteId: string; issueId: string; teamId?: string }>) @{
	const search = computed(() => pageSearch(url.search));
	const session = computed(() => url.searchParams.get('session') ?? '');
	const websiteId = params.websiteId;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(`${base}/errors/${params.issueId}`, search));
	const view = computed(async () => loadIssue(websiteId, params.issueId, base, search));
	@try {
		<Shell shell={shell}>
			<title>{`${view.header.name} | Umami`}</title>
			<PageBody>
				<WebsiteHeader header={view.header} />
				<ErrorIssue view={view} />
			</PageBody>
			<SessionDialog session={session} website={websiteId} search={search} />
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
