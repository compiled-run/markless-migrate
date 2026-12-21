// /deals: acrm/deals/DealList.tsx (desktop): the board (components/deals/board.tsrx).
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { DealsBoard } from '../../components/deals/board.tsrx';
import { Layout } from '../../components/layout.tsrx';
import { identity } from '../../lib/data.ts';

export default function Deals({ url }: PageProps) @{
	const page = computed(async () => ({ me: (await identity())! }));

	@try {
		<Layout path={url.pathname} me={page.me}>
			<DealsBoard search={url.search} />
		</Layout>
	} @pending {
		<div id="root"></div>
	}
}
