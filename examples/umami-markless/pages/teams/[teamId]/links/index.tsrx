// Written by scripts/team-pages.mjs from pages/links/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { TrackedList } from '#components/tracked/tracked-list.tsrx';
import { t } from '#lib/i18n.ts';
import { loadTrackedList } from '#server/pages/tracked.ts';
import { loadShell } from '#server/shell.ts';

/** /links, and /teams/:teamId/links. */
export default function Links({ params, url }: PageProps<{ teamId?: string }>) @{
	const search = computed(() => url.search);
	const teamId = params.teamId ?? '';
	const shell = computed(async () => loadShell(teamId ? `/teams/${teamId}/links` : '/links', search));
	const view = computed(async () => loadTrackedList('links', teamId, search));
	@try {
		<Shell shell={shell}>
			<title>{`${t('label.links')} | Umami`}</title>
			<PageBody><TrackedList view={view} /></PageBody>
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.error')}</p>
	}
}
