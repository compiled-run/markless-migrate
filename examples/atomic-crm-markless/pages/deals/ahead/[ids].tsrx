// /deals/ahead/5,12,31: those deals' dialogs and nothing else, asked for by the board before one is pressed
// (lib/deal-ahead.ts). Never visited.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { DealShow } from '../../../components/deals/deal-show.tsrx';
import { identity } from '../../../lib/data.ts';
import { dealView } from '../../../lib/deals.ts';

export default function DealsAhead({ params }: PageProps<{ ids: string }>) @{
	const page = computed(async () => {
		const me = (await identity())!;
		const asked = String(params.ids).split(',').map(Number).filter((id) => Number.isInteger(id) && id > 0).slice(0, 12);
		// All of them at once; each dialog finds its own with the request (server/client.ts). One that is gone is left out.
		const there = await Promise.all(asked.map((id) => dealView(id, me.id).then(() => id, () => 0)));
		return { ids: there.filter(Boolean).map((id) => ({ id })) };
	});

	@try {
		<div>
			@for (const deal of page.ids; key deal.id) {
				<div data-deal-ahead={String(deal.id)}>
					<DealShow dealId={deal.id} card={null} />
				</div>
			}
		</div>
	} @pending {
		<span></span>
	}
}
