// The board, under every address of /deals (acrm/deals/DealList.tsx); the page of a deal, its form or a new deal puts its
// dialog over it as children. Pressed, a dialog is there at once, as `opening` until its page is.
import { computed, state, type Children } from '@markless/core';
import { navigate } from '@markless/router';
import { DealsBoard } from './board.tsrx';
import { DealOpening, NewDealOpening } from './opening.tsrx';
import { Layout } from '../layout.tsrx';
import { dealDialogs, type Opening } from '../../lib/deal-dialogs.ts';
import { listAddress } from '../../lib/list-memory.ts';
import { me } from '../../server/pages.ts';

export function DealsPage({ path, search, children }: { path: string; search: string; children?: Children }) @{
	const page = computed(async () => ({ me: await me() }));
	let opening = state<Opening | null>(null);
	const show = (event: Event) => {
		opening = (event as CustomEvent<Opening | null>).detail;
		if (!opening) void navigate(listAddress('/deals'), { scroll: false });
	};

	<>
		@try {
			<Layout path={path} me={page.me}>
				<DealsBoard search={search} path={path} />
			</Layout>
		} @pending {
			<div id="root"></div>
		}
		<div id="deal-dialogs" style="display: contents;" attach={dealDialogs} onDealdialog={show} onDealleft={() => (opening = null)}>
			@if (opening?.card) {
				<DealOpening id={opening.card.id} card={opening.card} />
			}
			@if (opening?.create) {
				<NewDealOpening />
			}
			{children}
		</div>
	</>
}
