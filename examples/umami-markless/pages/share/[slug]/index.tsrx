import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Board } from '#components/boards/board-view.tsrx';
import { PageWait } from '#components/page.tsrx';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { TrackedPage } from '#components/tracked/tracked-page.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { FullView } from '#components/website/full-view.tsrx';
import { Overview } from '#components/website/overview.tsrx';
import { t } from '#lib/i18n.ts';
import { loadShared, loadSharedTop } from '#server/pages/shared.ts';

/** What a share link opens. */
export default function Shared({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => url.search);
	const wide = computed(() => url.searchParams.get('view') ?? '');
	const top = computed(async () => loadSharedTop(params.slug, search));
	const page = computed(async () => loadShared(params.slug, search));
	// One of the three is there. As lists of nought or one, beside the frame's own date filter, the filter button in such a
	// row does nothing (umami-LOG.md, 70)
	const site = computed(() => page.sites[0]);
	const tracked = computed(() => page.tracked[0]);
	const board = computed(() => page.boards[0]);
	const id = computed(() => page.sites[0]?.site.id ?? page.tracked[0]?.header.id ?? '');
	const path = computed(() => page.sites[0]?.site.href ?? page.tracked[0]?.header.href ?? '');
	const without = computed(() => (page.sites.length > 0 ? '' : 'path fullPath entry exit title language screen event'));
	@try {
		<ShareFrame share={top.share}>
			<div class="flex flex-col" style="margin-bottom:calc(-1 * var(--zen-gap))">
				@for (const header of top.headers; key header.id) {
					<WebsiteHeader header={header} actions={false} linked={false} />
				}
			</div>
			@try {
				<div class="contents">
					@if (page.sites.length > 0) {
						<div class="contents">
							<Overview view={site!} search={search} readonly={true} />
						</div>
					}
					@if (page.tracked.length > 0) {
						<div class="contents">
							<TrackedPage view={tracked!} search={search} actions={false} />
						</div>
					}
					@if (page.boards.length > 0) {
						<div class="contents">
							<Board view={board!} actions={false} />
						</div>
					}
					<FullView view={wide} without={without} websiteId={id} path={path} search={search} />
				</div>
			} @pending {
				<PageWait />
			} @catch {
				<p role="alert" class="p-6">{t('message.error')}</p>
			}
		</ShareFrame>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
