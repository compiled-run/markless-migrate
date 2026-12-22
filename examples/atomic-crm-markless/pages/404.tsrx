// Any address without a page (admin/not-found.tsx), and on a phone those only the desktop admin has (middleware/request.ts);
// `?bare`: an address of a resource that has no page there, where the original draws its bars and nothing else.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { HistoryIcon } from '../components/icons/history.tsrx';
import { SearchXIcon } from '../components/icons/search-x.tsrx';
import { Layout } from '../components/layout.tsrx';
import { MobileLayout } from '../components/mobile/layout.tsrx';
import { identity, isMobile } from '../lib/data.ts';
import { activeSales } from '../lib/sales.ts';
import { button } from '../lib/ui.ts';

export default function NotFound({ url }: PageProps) @{
	const page = computed(async () => {
		const [me, mobile] = await Promise.all([identity(), isMobile()]);
		return { me: me!, mobile, bare: url.search === '?bare' || url.pathname.startsWith('/companies'), sales: mobile ? await activeSales() : [] };
	});

	@try {
		@if (page.mobile) {
			<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={0} contactName="">
				@if (!page.bare) {
					<div class="flex min-h-[50vh] flex-1 flex-col items-center justify-center gap-2 text-center">
						<SearchXIcon cls="h-16 w-16 text-muted-foreground" />
						<h1 class="text-2xl font-semibold">Not Found</h1>
						<p class="max-w-xl text-muted-foreground">Either you typed a wrong URL, or you followed a bad link.</p>
						<button type="button" tabindex="0" data-slot="button" class={button('default', 'default', 'mt-3 cursor-pointer')} onClick={() => history.go(-1)}>
							<HistoryIcon />
							Go Back
						</button>
					</div>
				}
			</MobileLayout>
		} @else {
			<Layout path={url.pathname} me={page.me}>
				<div class="flex min-h-[50vh] flex-1 flex-col items-center justify-center gap-2 text-center">
					<SearchXIcon cls="h-16 w-16 text-muted-foreground" />
					<h1 class="text-2xl font-semibold">Not Found</h1>
					<p class="max-w-xl text-muted-foreground">Either you typed a wrong URL, or you followed a bad link.</p>
					<button type="button" tabindex="0" data-slot="button" class={button('default', 'default', 'mt-3 cursor-pointer')} onClick={() => history.go(-1)}>
						<HistoryIcon />
						Go Back
					</button>
				</div>
			</Layout>
		}
	} @pending {
		<div id="root"></div>
	}
}
