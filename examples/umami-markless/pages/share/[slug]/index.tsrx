import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Board } from '#components/boards/board-view.tsrx';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { TrackedPage } from '#components/tracked/tracked-page.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { FullView } from '#components/website/full-view.tsrx';
import { Overview } from '#components/website/overview.tsrx';
import { t } from '#lib/i18n.ts';
import { loadShared } from '#server/pages/shared.ts';

/** What a share link opens. */
export default function Shared({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => url.search);
	const wide = computed(() => url.searchParams.get('view') ?? '');
	const page = computed(async () => loadShared(params.slug, search));
	@try {
		<ShareFrame share={page.share}>
			<title>{`${page.name} | Umami`}</title>
			<div class="contents">
				@for (const view of page.sites; key view.header.id) {
					<div class="flex flex-col">
						<WebsiteHeader header={view.header} actions={false} linked={false} />
						<Overview view={view} search={search} readonly={true} />
						<FullView view={wide} without="" websiteId={view.header.id} path={view.header.href} search={search} />
					</div>
				}
			</div>
			<div class="contents">
				@for (const view of page.tracked; key view.header.id) {
					<div class="contents">
						<TrackedPage view={view} search={search} actions={false} />
						<FullView view={wide} without="path fullPath entry exit title language screen event" websiteId={view.header.id} path={view.header.href} search={search} />
					</div>
				}
			</div>
			<div class="contents">
				@for (const view of page.boards; key view.id) {
					<Board view={view} actions={false} />
				}
			</div>
		</ShareFrame>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
