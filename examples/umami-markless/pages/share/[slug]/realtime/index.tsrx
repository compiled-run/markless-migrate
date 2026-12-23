import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { PageWait } from '#components/page.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { SessionDialog } from '#components/session-dialog.tsrx';
import { Realtime } from '#components/website/realtime.tsrx';
import { loadRealtime } from '#server/pages/realtime.ts';
import { t } from '#lib/i18n.ts';
import { pageSearch } from '#lib/page-search.ts';
import { loadShareTop } from '#server/share.ts';

export default function ShareRealtime({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => pageSearch(url.search));
	const session = computed(() => url.searchParams.get('session') ?? '');
	const page = computed(async () => loadShareTop(params.slug, 'realtime', search));
	const first = computed(async () => {
		const { share, header } = await loadShareTop(params.slug, 'realtime', search);
		return loadRealtime(share.websiteId, header.domain, share.token);
	});
	@try {
		<ShareFrame share={page.share}>
			<title>{`${page.header.name} | Umami`}</title>
			<div class="flex flex-col">
				<WebsiteHeader header={page.header} actions={false} linked={false} />
				@try {
					<Realtime first={first} websiteId={page.header.id} domain={page.header.domain} />
				} @pending {
					<PageWait />
				} @catch {
					<p role="alert" class="p-6">{t('message.error')}</p>
				}
			</div>
			<SessionDialog session={page.share.showsVisits ? session : ''} website={page.share.websiteId} search={page.share.search} />
		</ShareFrame>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
