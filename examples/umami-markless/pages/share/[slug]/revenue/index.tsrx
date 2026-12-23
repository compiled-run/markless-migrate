import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SessionDialog } from '#components/session-dialog.tsrx';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { PageWait } from '#components/page.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Revenue } from '#components/website/revenue.tsrx';
import { t } from '#lib/i18n.ts';
import { pageSearch } from '#lib/page-search.ts';
import { loadRevenue } from '#server/pages/revenue.ts';
import { loadShareTop } from '#server/share.ts';

export default function ShareRevenue({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => pageSearch(url.search));
	const session = computed(() => url.searchParams.get('session') ?? '');
	const page = computed(async () => loadShareTop(params.slug, 'revenue', search));
	const view = computed(async () => {
		const { share } = await loadShareTop(params.slug, 'revenue', search);
		return loadRevenue(share.websiteId, share.base, share.search, { shareToken: share.token, canFilter: share.canFilter });
	});
	@try {
		<ShareFrame share={page.share}>
			<title>{`${page.header.name} | Umami`}</title>
			<div class="flex flex-col">
				<WebsiteHeader header={page.header} actions={false} linked={false} />
				@try {
					<Revenue view={view} search={page.share.search} />
				} @pending {
					<PageWait />
				} @catch {
					<p role="alert" class="p-6">{t('message.error')}</p>
				}
			</div>
			<SessionDialog session={page.share.showsVisits ? session : ''} website={page.header.id} search={page.share.search} />
		</ShareFrame>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
