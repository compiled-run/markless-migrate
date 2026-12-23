// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/errors/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { ErrorList } from '#components/website/errors.tsrx';
import { t } from '#lib/i18n.ts';
import { loadErrors } from '#server/pages/errors.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/errors, and the same under a team. */
export default function WebsiteErrors({ params, url }: PageProps<{ websiteId: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const websiteId = params.websiteId;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(`${base}/errors`, search));
	const view = computed(async () => loadErrors(websiteId, base, search));
	@try {
		<Shell shell={shell}>
			<title>{`${view.header.name} | Umami`}</title>
			<PageBody>
				<WebsiteHeader header={view.header} />
				<ErrorList view={view} />
			</PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
