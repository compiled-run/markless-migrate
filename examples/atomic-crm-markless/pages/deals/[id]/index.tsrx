// /deals/:id: the board with acrm/deals/DealEdit.tsx open over it (components/deals/deal-edit.tsrx).
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { DealsBoard } from '../../../components/deals/board.tsrx';
import { DealEdit } from '../../../components/deals/deal-edit.tsrx';
import { Layout } from '../../../components/layout.tsrx';
import { identity } from '../../../lib/data.ts';

export default function DealsEdit({ url, params }: PageProps<{ id: string }>) @{
	const page = computed(async () => ({ me: (await identity())! }));

	@try {
		<>
			<Layout path={url.pathname} me={page.me}>
				<DealsBoard search={url.search} behind={true} />
			</Layout>
			<DealEdit dealId={params.id} />
		</>
	} @pending {
		<div id="root"></div>
	}
}
