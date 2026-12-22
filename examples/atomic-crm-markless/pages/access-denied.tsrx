// /access-denied (admin/access-denied.tsx): where someone who is no administrator lands from the users' pages and the
// settings (middleware/request.ts).
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { LockIcon } from '../components/icons/lock.tsrx';
import { Layout } from '../components/layout.tsrx';
import { MobileLayout } from '../components/mobile/layout.tsrx';
import { identity, isMobile } from '../lib/data.ts';
import { activeSales } from '../lib/sales.ts';

export default function AccessDenied({ url }: PageProps) @{
	const page = computed(async () => {
		const [me, mobile] = await Promise.all([identity(), isMobile()]);
		return { me: me!, mobile, sales: mobile ? await activeSales() : [] };
	});

	@try {
		@if (page.mobile) {
			<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={0} contactName="">
				<div class="flex min-h-[50vh] flex-1 flex-col items-center justify-center gap-2 text-center">
					<LockIcon cls="h-16 w-16 text-muted-foreground" />
					<h1 class="text-2xl font-semibold">Access denied</h1>
					<p class="max-w-xl text-muted-foreground">You don't have the right permissions to access this page</p>
				</div>
			</MobileLayout>
		} @else {
			<Layout path={url.pathname} me={page.me}>
				<div class="flex min-h-[50vh] flex-1 flex-col items-center justify-center gap-2 text-center">
					<LockIcon cls="h-16 w-16 text-muted-foreground" />
					<h1 class="text-2xl font-semibold">Access denied</h1>
					<p class="max-w-xl text-muted-foreground">You don't have the right permissions to access this page</p>
				</div>
			</Layout>
		}
	} @pending {
		<div id="root"></div>
	}
}
