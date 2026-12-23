import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { SessionDialog } from '#components/session-dialog.tsrx';
import { Realtime } from '#components/website/realtime.tsrx';
import { loadHeader } from '#server/pages/overview.ts';
import { loadRealtime } from '#server/pages/realtime.ts';
import { t } from '#lib/i18n.ts';
import { pageSearch } from '#lib/page-search.ts';
import { loadShare } from '#server/share.ts';

export default function ShareRealtime({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => pageSearch(url.search));
	const session = computed(() => url.searchParams.get('session') ?? '');
	const page = computed(async () => {
		const share = await loadShare(params.slug, 'realtime', search);
		const header = await loadHeader(share.websiteId, share.base, share.token);
		return { share, view: { header, first: await loadRealtime(share.websiteId, header.domain, share.token) } };
	});
	@try {
		<ShareFrame share={page.share}>
			<title>{`${page.view.header.name} | Umami`}</title>
			<div class="flex flex-col">
				<WebsiteHeader header={page.view.header} actions={false} linked={false} />
				<Realtime first={page.view.first} websiteId={page.view.header.id} domain={page.view.header.domain} />
			</div>
			<SessionDialog session={page.share.showsVisits ? session : ''} website={page.share.websiteId} search={page.share.search} />
		</ShareFrame>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
