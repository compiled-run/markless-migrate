// /tasks: acrm/tasks/MobileTasksList.tsx, a route of the mobile admin only: "Tasks" and my tasks by due date
// (TasksListByDueDate). The desktop admin knows tasks, with no page for them: only its bars.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { Layout } from '../../components/layout.tsrx';
import { MobileHeader } from '../../components/mobile/header.tsrx';
import { MobileLayout } from '../../components/mobile/layout.tsrx';
import { TasksByDueDate } from '../../components/tasks-by-due-date.tsrx';
import { identity, isMobile } from '../../lib/data.ts';
import { activeSales } from '../../lib/sales.ts';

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
			<Layout path={url.pathname} me={page.me}><span></span></Layout>
		}
	} @pending {
		<div id="root"></div>
	}
}
