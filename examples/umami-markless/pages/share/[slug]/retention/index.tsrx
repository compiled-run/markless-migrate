import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Retention } from '#components/website/retention.tsrx';
import { t } from '#lib/i18n.ts';
import { loadRetention } from '#server/pages/retention.ts';
import { loadShare } from '#server/share.ts';

export default function ShareRetention({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => url.search);
	const page = computed(async () => {
		const share = await loadShare(params.slug, 'retention', search);
		return { share, view: await loadRetention(share.websiteId, share.base, share.search, { shareToken: share.token, canFilter: share.canFilter }) };
	});
	@try {
		<ShareFrame share={page.share}>
			<title>{`${page.view.header.name} | Umami`}</title>
			<div class="flex flex-col">
				<WebsiteHeader header={page.view.header} actions={false} linked={false} />
				<Retention view={page.view} />
			</div>
		</ShareFrame>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
