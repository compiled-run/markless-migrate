import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { PageWait } from '#components/page.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Retention } from '#components/website/retention.tsrx';
import { t } from '#lib/i18n.ts';
import { loadRetention } from '#server/pages/retention.ts';
import { loadShareTop } from '#server/share.ts';

export default function ShareRetention({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => url.search);
	const page = computed(async () => loadShareTop(params.slug, 'retention', search));
	const view = computed(async () => {
		const { share } = await loadShareTop(params.slug, 'retention', search);
		return loadRetention(share.websiteId, share.base, share.search, { shareToken: share.token, canFilter: share.canFilter });
	});
	@try {
		<ShareFrame share={page.share}>
			<title>{`${page.header.name} | Umami`}</title>
			<div class="flex flex-col">
				<WebsiteHeader header={page.header} actions={false} linked={false} />
				@try {
					<Retention view={view} search={search} />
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
