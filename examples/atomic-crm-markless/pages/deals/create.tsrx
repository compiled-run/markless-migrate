// /deals/create: the board with acrm/deals/DealCreate.tsx open over it (components/deals/deal-create.tsrx).
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { DealsBoard } from '../../components/deals/board.tsrx';
import { DealCreate } from '../../components/deals/deal-create.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { identity } from '../../lib/data.ts';
import { activeSales } from '../../lib/sales.ts';

export default function DealsCreate({ url }: PageProps) @{
	const page = computed(async () => ({ me: (await identity())!, sales: await activeSales() }));

	@try {
		<Layout path={url.pathname} me={page.me}>
			<DealsBoard search={url.search} />
			<DealCreate meId={page.me.id} sales={page.sales} />
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}
