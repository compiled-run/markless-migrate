// Written by scripts/team-pages.mjs from pages/links/[linkId]/edit/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Shell } from '#components/shell.tsrx';
import { TrackedEdit } from '#components/tracked/tracked-page.tsrx';
import { t } from '#lib/i18n.ts';
import { loadTrackedEdit } from '#server/pages/tracked.ts';
import { loadShell } from '#server/shell.ts';

/** /links/:linkId/edit, and the same under a team. */
export default function LinkEdit({ params }: PageProps<{ linkId: string; teamId?: string }>) @{
	const shell = computed(async () => loadShell(`${params.teamId ? `/teams/${params.teamId}` : ''}/links/${params.linkId}/edit`, ''));
	const view = computed(async () => loadTrackedEdit('links', params.linkId, params.teamId ?? ''));
	@try {
		<Shell shell={shell}>
			<title>{`${view.header.name} | Umami`}</title>
			<TrackedEdit view={view} />
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
