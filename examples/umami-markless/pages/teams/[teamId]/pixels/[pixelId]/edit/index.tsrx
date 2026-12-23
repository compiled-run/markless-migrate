// Written by scripts/team-pages.mjs from pages/pixels/[pixelId]/edit/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Shell } from '#components/shell.tsrx';
import { TrackedEdit } from '#components/tracked/tracked-page.tsrx';
import { t } from '#lib/i18n.ts';
import { loadTrackedEdit } from '#server/pages/tracked.ts';
import { loadShell } from '#server/shell.ts';

/** /pixels/:pixelId/edit, and the same under a team. */
export default function PixelEdit({ params }: PageProps<{ pixelId: string; teamId?: string }>) @{
	const shell = computed(async () => loadShell(`${params.teamId ? `/teams/${params.teamId}` : ''}/pixels/${params.pixelId}/edit`, ''));
	const view = computed(async () => loadTrackedEdit('pixels', params.pixelId, params.teamId ?? ''));
	@try {
		<Shell shell={shell}>
			<title>{`${view.header.name} | Umami`}</title>
			<TrackedEdit view={view} />
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
