import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Conversions } from '#components/website/conversions.tsrx';
import { t } from '#lib/i18n.ts';
import { loadConversions } from '#server/pages/conversions.ts';
import { loadShare } from '#server/share.ts';

export default function ShareFunnels({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => url.search);
	const page = computed(async () => {
		const share = await loadShare(params.slug, 'funnels', search);
		return { share, view: await loadConversions('funnels', share.websiteId, share.base, share.search, { shareToken: share.token, canFilter: share.canFilter }) };
	});
	@try {
		<ShareFrame share={page.share}>
			<title>{`${page.view.header.name} | Umami`}</title>
			<div class="flex flex-col">
				<WebsiteHeader header={page.view.header} actions={false} linked={false} />
				<Conversions view={page.view} search={search} />
			</div>
		</ShareFrame>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
