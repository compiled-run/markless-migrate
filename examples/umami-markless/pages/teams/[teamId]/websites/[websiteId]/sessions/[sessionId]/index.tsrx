// Written by scripts/team-pages.mjs from pages/websites/[websiteId]/sessions/[sessionId]/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody } from '#components/page.tsrx';
import { SessionProfile } from '#components/session-dialog.tsrx';
import { Shell } from '#components/shell.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { t } from '#lib/i18n.ts';
import { loadHeader } from '#server/pages/overview.ts';
import { loadShell } from '#server/shell.ts';

/** /websites/:websiteId/sessions/:sessionId: one visitor on a page of their own. */
export default function WebsiteSession({ params }: PageProps<{ websiteId: string; sessionId: string; teamId?: string }>) @{
	const { websiteId, sessionId } = params;
	const base = `${params.teamId ? `/teams/${params.teamId}` : ''}/websites/${websiteId}`;
	const shell = computed(async () => loadShell(`${base}/sessions`, ''));
	const header = computed(async () => loadHeader(websiteId, base));
	@try {
		<Shell shell={shell}>
			<title>{`${t('label.session')} | Umami`}</title>
			<PageBody>
				<WebsiteHeader header={header} />
				<SessionProfile id={sessionId} website={websiteId} search="" alone />
			</PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
