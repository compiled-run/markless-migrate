// /companies/:id/show: the company with its activity tab (components/companies/company-show.tsrx); on mobile its
// details and contacts (components/mobile/company-show.tsrx).
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { CompanyShowView } from '../../../../components/companies/company-show.tsrx';
import { Layout } from '../../../../components/layout.tsrx';
import { MobileCompanyShow } from '../../../../components/mobile/company-show.tsrx';
import { MobileLayout } from '../../../../components/mobile/layout.tsrx';
import { company } from '../../../../server/pages.ts';

export default function CompanyShow({ url, params }: PageProps<{ id: string }>) @{
	const page = computed(async () => company(Number(params.id)));

	@try {
		@if (page.mobile) {
			<MobileLayout path={url.pathname} meId={page.me.id} sales={page.sales} contactId={0} contactName="">
				<MobileCompanyShow view={page.view!} />
			</MobileLayout>
		} @else {
			<Layout path={url.pathname} me={page.me}>
				<CompanyShowView companyId={params.id} tab="activity" search={url.search} meId={page.me.id} />
			</Layout>
		}
	} @pending {
		<div id="root"></div>
	}
}
