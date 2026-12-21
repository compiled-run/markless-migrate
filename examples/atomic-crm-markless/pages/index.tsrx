// /: acrm/dashboard/Dashboard.tsx. With no contact yet, the onboarding stepper; with no note, its second step;
// otherwise hot contacts, the deals chart (when there are deals), the activity log and my tasks. On mobile
// (MobileDashboard.tsx): the logo header, then the stepper or the activity log.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { HotContacts } from '../components/dashboard/hot-contacts.tsrx';
import { DealsChart, LatestActivity, UpcomingTasks } from '../components/dashboard/panels.tsrx';
import { Stepper } from '../components/dashboard/stepper.tsrx';
import { Layout } from '../components/layout.tsrx';
import { MobileHeader } from '../components/mobile/header.tsrx';
import { MobileLayout } from '../components/mobile/layout.tsrx';
import { DARK_MODE_LOGO, LIGHT_MODE_LOGO } from '../lib/logos.ts';
import { activeSales } from '../lib/sales.ts';
import { getList, identity, isMobile } from '../lib/data.ts';

export default function Dashboard({ url }: PageProps) @{
	const page = computed(async () => {
		const [me, mobile, sales] = await Promise.all([identity(), isMobile(), activeSales()]);
		const [contacts, notes, deals] = await Promise.all([
			getList('contacts', { pagination: { page: 1, perPage: 1 } }),
			getList('contact_notes', { pagination: { page: 1, perPage: 1 } }),
			getList('deals', { pagination: { page: 1, perPage: 1 } }),
		]);
		const first = contacts.data[0];
		return { me: me!, mobile, sales, contacts: contacts.total, firstContact: first?.id ?? null, firstName: first ? `${first.first_name} ${first.last_name}` : '', notes: notes.total, deals: deals.total };
	});

	@try {
		@if (page.mobile) {
			<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={0} contactName="">
				<MobileHeader>
					<div class="flex items-center gap-2 text-secondary-foreground no-underline py-3">
						<img class="[.light_&]:hidden h-6" src={DARK_MODE_LOGO} alt="Atomic CRM" />
						<img class="[.dark_&]:hidden h-6" src={LIGHT_MODE_LOGO} alt="Atomic CRM" />
						<h1 class="text-xl font-semibold">Atomic CRM</h1>
					</div>
				</MobileHeader>
				<main class="max-w-screen-xl mx-auto pt-18 px-4 pb-24 min-h-screen overflow-y-auto" id="main-content">
					@if (page.contacts > 0 && page.notes > 0) {
						<div class="grid grid-cols-1 md:grid-cols-12 gap-6 mt-1">
							<LatestActivity meId={page.me.id} mobile={true} />
						</div>
					} @else {
						<Stepper step={page.contacts ? 2 : 1} contactId={page.firstContact ?? 0} contactName={page.firstName} mobile={true} />
					}
				</main>
			</MobileLayout>
		} @else {
			<Layout path={url.pathname} me={page.me}>
				<div hidden={page.contacts > 0 && page.notes > 0}>
					<Stepper step={page.contacts ? 2 : 1} contactId={page.firstContact ?? 0} contactName={page.firstName} mobile={false} />
				</div>
				<div class="grid grid-cols-1 md:grid-cols-12 gap-6 mt-1" hidden={!page.contacts || !page.notes}>
					<div class="md:col-span-3">
						<div class="flex flex-col gap-4">
							<HotContacts saleId={page.me.id} />
						</div>
					</div>
					<div class="md:col-span-6">
						<div class="flex flex-col gap-6">
							<div hidden={!page.deals}>
								<DealsChart />
							</div>
							<LatestActivity meId={page.me.id} />
						</div>
					</div>
					<div class="md:col-span-3">
						<UpcomingTasks meId={page.me.id} />
					</div>
				</div>
			</Layout>		}
	} @pending {
		<div id="root"></div>
	} @catch (error) {
		<div id="root">{error.message}</div>
	}
}
