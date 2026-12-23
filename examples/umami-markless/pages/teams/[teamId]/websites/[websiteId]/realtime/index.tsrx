// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/realtime/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Realtime } from '#components/website/realtime.tsrx';
import { t } from '#lib/i18n.ts';
import { loadHeader } from '#server/pages/overview.ts';
import { loadRealtime } from '#server/pages/realtime.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/realtime: the last half hour, kept fresh. */
export default function RealtimePage({ params, url }: PageProps<{ websiteId: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const websiteId = params.websiteId;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(`${base}/realtime`, search));
	const page = computed(async () => {
		const header = await loadHeader(websiteId, base);
		return { header, first: await loadRealtime(websiteId, header.domain) };
	});
	@try {
		<Shell shell={shell} search={search}>
			<title>{`${page.header.name} | Umami`}</title>
			<PageBody>
				<WebsiteHeader header={page.header} />
				<Realtime first={page.first} websiteId={websiteId} domain={page.header.domain} />
			</PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
