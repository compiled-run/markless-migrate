import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { SessionDialog } from '#components/session-dialog.tsrx';
import { ShareFrame } from '#components/share/share-frame.tsrx';
import { WebsiteHeader } from '#components/website/header.tsrx';
import { Sessions } from '#components/website/sessions.tsrx';
import { t } from '#lib/i18n.ts';
import { pageSearch } from '#lib/page-search.ts';
import { loadSessions } from '#server/pages/sessions.ts';
import { loadShare } from '#server/share.ts';

export default function ShareSessions({ params, url }: PageProps<{ slug: string }>) @{
	const search = computed(() => pageSearch(url.search));
	const session = computed(() => url.searchParams.get('session') ?? '');
	const page = computed(async () => {
		const share = await loadShare(params.slug, 'sessions', search);
		return { share, view: await loadSessions(share.websiteId, share.base, share.search, { shareToken: share.token, canFilter: share.canFilter }) };
	});
	@try {
		<ShareFrame share={page.share}>
			<title>{`${page.view.header.name} | Umami`}</title>
			<div class="flex flex-col">
				<WebsiteHeader header={page.view.header} actions={false} linked={false} />
				<Sessions view={page.view} search={page.share.search} />
			</div>
			<SessionDialog session={page.share.showsVisits ? session : ''} website={page.view.header.id} search={page.share.search} />
		</ShareFrame>
	} @catch {
		<p role="alert" class="p-6">{t('message.not-found')}</p>
	}
}
