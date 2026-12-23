// /deals/ahead/5,12,31: those deals' dialogs and nothing else, asked for by the board before one is pressed
// (lib/deal-ahead.ts). Never visited.
import { computed } from '@markless/core';
import type { PageProps } from '@markless/router';
import { DealShow } from '../../../components/deals/deal-show.tsrx';
import { dealsAhead } from '../../../server/pages.ts';

export default function DealsAhead({ params }: PageProps<{ ids: string }>) @{
	const page = computed(async () => dealsAhead(String(params.ids)));

	@try {
		<div>
			@for (const deal of page.ids; key deal.id) {
				<div data-deal-ahead={deal.id}>
					<DealShow dealId={deal.id} />
				</div>
			}
		</div>
	} @pending {
		<span></span>
	}
}
