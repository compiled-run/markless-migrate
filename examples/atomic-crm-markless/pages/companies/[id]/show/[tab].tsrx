// /companies/:id/show/:tab (contacts, deals): the company with that tab (components/companies/company-show.tsrx).
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { CompanyShowView } from '../../../../components/companies/company-show.tsrx';
import { Layout } from '../../../../components/layout.tsrx';
import { identity } from '../../../../lib/data.ts';

export default function CompanyShowTab({ url, params }: PageProps<{ id: string; tab: string }>) @{
	const page = computed(async () => ({ me: (await identity())! }));

	@try {
		<Layout path={url.pathname} me={page.me}>
			<CompanyShowView companyId={params.id} tab={params.tab} search={url.search} meId={page.me.id} />
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}
