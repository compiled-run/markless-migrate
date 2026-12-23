// Written by scripts/team-pages.mjs from pages/pixels/[pixelId]/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { TrackedPage } from '#components/tracked/tracked-page.tsrx';
import { FullView } from '#components/website/full-view.tsrx';
import { t } from '#lib/i18n.ts';
import { loadTracked } from '#server/pages/tracked.ts';
import { loadShell } from '#server/shell.ts';

/** /pixels/:pixelId, and the same under a team. */
export default function PixelPage({ params, url }: PageProps<{ pixelId: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const wide = computed(() => url.searchParams.get('view') ?? '');
	const home = `${params.teamId ? `/teams/${params.teamId}` : ''}/pixels`;
	const shell = computed(async () => loadShell(`${home}/${params.pixelId}`, search));
	const view = computed(async () => loadTracked('pixels', params.pixelId, home, search));
	@try {
		<Shell shell={shell}>
			<title>{`${view.header.name} | Umami`}</title>
			<PageBody><TrackedPage view={view} search={search} /></PageBody>
			<FullView view={wide} without="path fullPath entry exit title language screen event" websiteId={view.header.id} path={view.header.href} search={search} />
		</Shell>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
