// Written by scripts/team-pages.mjs from pages/links/[linkId]/index.tsrx.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { PageBody } from '#components/page.tsrx';
import { Shell } from '#components/shell.tsrx';
import { TrackedPage } from '#components/tracked/tracked-page.tsrx';
import { FullView } from '#components/website/full-view.tsrx';
import { t } from '#lib/i18n.ts';
import { loadTracked } from '#server/pages/tracked.ts';
import { loadShell } from '#server/shell.ts';

/** /links/:linkId, and the same under a team. */
export default function LinkPage({ params, url }: PageProps<{ linkId: string; teamId?: string }>) @{
	const search = computed(() => url.search);
	const wide = computed(() => url.searchParams.get('view') ?? '');
	const home = `${params.teamId ? `/teams/${params.teamId}` : ''}/links`;
	const shell = computed(async () => loadShell(`${home}/${params.linkId}`, search));
	const view = computed(async () => loadTracked('links', params.linkId, home, search));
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
