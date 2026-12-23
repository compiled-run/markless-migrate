import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { PageWait } from '#components/page.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Breakdown } from '#components/website/breakdown.tsrx';
import { t } from '#lib/i18n.ts';
import { loadBreakdown } from '#server/pages/breakdown.ts';
import { loadShareTop } from '#server/share.ts';

export default function ShareBreakdown({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => url.search);
	const page = computed(async () => loadShareTop(params.slug, 'breakdown', search));
	const view = computed(async () => {
		const { share } = await loadShareTop(params.slug, 'breakdown', search);
		return loadBreakdown(share.websiteId, share.base, share.search, { shareToken: share.token, canFilter: share.canFilter });
	});
	@try {
		<ShareFrame share={page.share}>
			<title>{`${page.header.name} | Umami`}</title>
			<div class="flex flex-col">
				<WebsiteHeader header={page.header} actions={false} linked={false} />
				@try {
					<Breakdown view={view} search={search} />
				} @pending {
					<PageWait />
				} @catch {
					<p role="alert" class="p-6">{t('message.error')}</p>
				}
			</div>
		</ShareFrame>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
