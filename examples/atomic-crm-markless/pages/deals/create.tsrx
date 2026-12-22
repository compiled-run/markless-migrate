// /deals/create: the board with acrm/deals/DealCreate.tsx open over it (components/deals/deal-create.tsrx).
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { DealsBoard } from '../../components/deals/board.tsrx';
import { DealCreate } from '../../components/deals/deal-create.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { identity } from '../../lib/data.ts';
import { activeSales } from '../../lib/sales.ts';
import { configuration } from '../../lib/configuration.ts';

export default function DealsCreate({ url }: PageProps) @{
	const page = computed(async () => {
		const [me, sales, cfg] = await Promise.all([identity(), activeSales(), configuration()]);
		return { me: me!, sales, stages: cfg.dealStages, categories: cfg.dealCategories };
	});

	@try {
		<>
			<Layout path={url.pathname} me={page.me}>
				<DealsBoard search={url.search} behind={true} />
			</Layout>
			<DealCreate meId={page.me.id} sales={page.sales} stages={page.stages} categories={page.categories} />
		</>
	} @pending {
		<div id="root"></div>
	}
}
