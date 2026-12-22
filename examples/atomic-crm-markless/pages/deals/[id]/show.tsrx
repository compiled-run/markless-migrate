// /deals/:id/show: the board with acrm/deals/DealShow.tsx open over it (components/deals/deal-show.tsrx).
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { DealsBoard } from '../../../components/deals/board.tsrx';
import { DealShow } from '../../../components/deals/deal-show.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { identity } from '../../../lib/data.ts';

export default function DealsShow({ url, params }: PageProps<{ id: string }>) @{
	const page = computed(async () => ({ me: (await identity())! }));

	@try {
		<>
			<Layout path={url.pathname} me={page.me}>
				<DealsBoard search={url.search} behind={true} />
			</Layout>
			<DealShow dealId={params.id} meId={page.me.id} />
		</>
	} @pending {
		<div id="root"></div>
	}
}
