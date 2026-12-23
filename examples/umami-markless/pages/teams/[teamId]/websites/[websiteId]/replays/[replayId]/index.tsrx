// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/replays/[replayId]/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody } from '#components/page.tsrx';
import { ReplayAlone } from '#components/replay-dialog.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { t } from '#lib/i18n.ts';
import { loadHeader } from '#server/pages/overview.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/replays/:replayId: one recording on a page of its own. */
export default function WebsiteReplay({ params }: PageProps<{ websiteId: string; replayId: string; teamId?: string }>) @{
	const { websiteId, replayId } = params;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(`${base}/replays`, ''));
	const header = computed(async () => loadHeader(websiteId, base));
	@try {
		<Shell shell={shell}>
			<title>Session Replay | Umami</title>
			<PageBody>
				<WebsiteHeader header={header} />
				<ReplayAlone replay={replayId} website={websiteId} />
			</PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
