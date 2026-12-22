// /tasks: acrm/tasks/MobileTasksList.tsx, a route of the mobile admin only: "Tasks" and my tasks by due date
// (TasksListByDueDate). The desktop admin has no such route: its NotFound page.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { HistoryIcon } from '../../components/icons/history.tsrx';
import { SearchXIcon } from '../../components/icons/search-x.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { MobileHeader } from '../../components/mobile/header.tsrx';
import { MobileLayout } from '../../components/mobile/layout.tsrx';
import { TasksByDueDate } from '../../components/tasks-by-due-date.tsrx';
import { identity, isMobile } from '../../lib/data.ts';
import { activeSales } from '../../lib/sales.ts';
import { button } from '../../lib/ui.ts';

export default function Tasks({ url }: PageProps) @{
	const page = computed(async () => {
		const [me, mobile] = await Promise.all([identity(), isMobile()]);
		return { me: me!, mobile, sales: mobile ? await activeSales() : [] };
	});

	@try {
		@if (page.mobile) {
			<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={0} contactName="">
				<MobileHeader>
					<h1 class="text-xl font-semibold">Tasks</h1>
				</MobileHeader>
				<main class="max-w-screen-xl mx-auto pt-18 px-4 pb-24 min-h-screen overflow-y-auto" id="main-content">
					<div class="flex flex-col gap-4">
						<TasksByDueDate saleId={page.me.id} contactId={null} perPage={10} empty="Tasks added to your contacts will appear here." />
					</div>
				</main>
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
