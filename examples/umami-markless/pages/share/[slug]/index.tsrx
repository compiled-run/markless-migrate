import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { FullView } from '#components/website/full-view.tsrx';
import { Overview } from '#components/website/overview.tsrx';
import { loadOverview } from '#server/pages/overview.ts';
import { t } from '#lib/i18n.ts';
import { loadShare } from '#server/share.ts';

export default function ShareOverview({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => url.search);
	const wide = computed(() => url.searchParams.get('view') ?? '');
	const page = computed(async () => {
		const share = await loadShare(params.slug, '', search);
		return { share, view: await loadOverview(share.websiteId, share.base, share.search, { shareToken: share.token, canFilter: share.canFilter }) };
	});
	@try {
		<ShareFrame share={page.share}>
			<title>{`${page.view.header.name} | Umami`}</title>
			<div class="flex flex-col">
				<WebsiteHeader header={page.view.header} actions={false} linked={false} />
				<Overview view={page.view} search={search} readonly={true} />
				<FullView view={wide} without="" websiteId={page.view.header.id} path={page.view.header.href} search={search} />
			</div>
		</ShareFrame>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
