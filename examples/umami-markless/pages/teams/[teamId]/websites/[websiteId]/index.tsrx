// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Overview } from '#components/website/overview.tsrx';
import { FullView } from '#components/website/full-view.tsrx';
import { t } from '#lib/i18n.ts';
import { loadOverview } from '#server/pages/overview.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId, and the same under a team. */
export default function WebsiteOverview({ params, url }: PageProps<{ websiteId: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const wide = computed(() => url.searchParams.get('view') ?? '');
	const websiteId = params.websiteId;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(base, search));
	const view = computed(async () => loadOverview(websiteId, base, search));
	@try {
		<Shell shell={shell}>
			<title>{`${view.header.name} | Umami`}</title>
			<PageBody>
				<WebsiteHeader header={view.header} />
				<Overview view={view} search={search} readonly={false} />
			</PageBody>
			<FullView view={wide} without="" websiteId={view.header.id} path={view.header.href} search={search} />
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
