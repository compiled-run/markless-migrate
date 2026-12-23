// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/utm/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody, PageWait } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Utm } from '#components/website/utm.tsrx';
import { t } from '#lib/i18n.ts';
import { loadUtm } from '#server/pages/utm.ts';
import { loadHeader } from '#server/pages/overview.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/utm, and the same under a team. */
export default function WebsiteUtm({ params, url }: PageProps<{ websiteId: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const websiteId = params.websiteId;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(`${base}/utm`, search));
	const header = computed(async () => loadHeader(websiteId, base));
	const view = computed(async () => loadUtm(websiteId, base, search));
	@try {
		<Shell shell={shell}>
			<title>{`${header.name} | Umami`}</title>
			<PageBody>
				<WebsiteHeader header={header} />
				@try {
					<Utm view={view} search={search} />
				} @pending {
					<PageWait />
				} @catch {
					<p role="alert" class="p-6">{t('message.error')}</p>
				}
			</PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
