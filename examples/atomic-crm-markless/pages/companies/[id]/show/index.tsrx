// /companies/:id/show: the company with its activity tab (components/companies/company-show.tsrx); on mobile its
// details and contacts (components/mobile/company-show.tsrx).
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { CompanyShowView } from '../../../../components/companies/company-show.tsrx';
import { Layout } from '../../../../components/layout.tsrx';
import { companyAhead } from '../../../../lib/ahead.ts';
import { identity, isMobile } from '../../../../lib/data.ts';
import { companyPage } from '../../../../lib/company-show.ts';
import { activeSales } from '../../../../lib/sales.ts';
import { MobileCompanyShow } from '../../../../components/mobile/company-show.tsrx';
import { MobileLayout } from '../../../../components/mobile/layout.tsrx';

export default function CompanyShow({ url, params }: PageProps<{ id: string }>) @{
	const page = computed(async () => {
		const [me, mobile] = await Promise.all([identity(), isMobile()]);
		if (!mobile) await companyAhead(Number(params.id), me!.id);
		if (!mobile) return { me: me!, mobile, sales: [], view: null };
		const [sales, view] = await Promise.all([activeSales(), companyPage(Number(params.id), me!.id, 'contacts', { field: 'last_name', order: 'ASC' })]);
		return { me: me!, mobile, sales, view };
	});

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
