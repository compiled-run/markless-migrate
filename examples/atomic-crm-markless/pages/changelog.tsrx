// /changelog: acrm/misc/ChangelogPage.tsx: the original's CHANGELOG.md (components/changelog-content.tsrx) in a card;
// on mobile under a header with a back button to /settings.
import { computed } from '@markless/core';
import { navigate, type PageProps } from '@markless/router';
import { ChangelogContent } from '../components/changelog-content.tsrx';
import { ChevronLeftIcon } from '../components/icons/chevron-left.tsrx';
import { Layout } from '../components/layout.tsrx';
import { MobileHeader } from '../components/mobile/header.tsrx';
import { MobileLayout } from '../components/mobile/layout.tsrx';
import { identity, isMobile } from '../lib/data.ts';
import { MARKDOWN } from '../lib/notes-ui.ts';
import { activeSales } from '../lib/sales.ts';
import { button, card, cardContent } from '../lib/ui.ts';

const HEADER = 'group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)';

export default function Changelog({ url }: PageProps) @{
	const page = computed(async () => {
		const [me, mobile] = await Promise.all([identity(), isMobile()]);
		return { me: me!, mobile, sales: mobile ? await activeSales() : [] };
	});

	@try {
		@if (page.mobile) {
			<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={0} contactName="">
				<MobileHeader>
					<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'icon', 'rounded-full size-5 pr-2')} onClick={() => void navigate('/settings')}>
						<ChevronLeftIcon cls="size-6" />
						<span class="sr-only">Back</span>
					</button>
					<div class="flex flex-1 min-w-0">
						<h1 class="text-xl font-semibold">Changelog</h1>
					</div>
				</MobileHeader>
				<main class="max-w-screen-xl mx-auto pt-18 px-4 pb-24 min-h-screen overflow-y-auto" id="main-content">
					<ChangelogContent cls={MARKDOWN} />
				</main>
			</MobileLayout>
		} @else {
			<Layout path={url.pathname} me={page.me}>
				<div class="max-w-3xl mx-auto my-8">
					<div data-slot="card" data-size="default" class={card()}>
						<div data-slot="card-header" class={HEADER}>
							<div data-slot="card-title" class="text-base leading-normal font-medium group-data-[size=sm]/card:text-sm">Changelog</div>
						</div>
						<div data-slot="card-content" class={cardContent()}>
							<ChangelogContent cls={MARKDOWN} />
						</div>
					</div>
				</div>
			</Layout>
		}
	} @pending {
		<div id="root"></div>
	}
}
