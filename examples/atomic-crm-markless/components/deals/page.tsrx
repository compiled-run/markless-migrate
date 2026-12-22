// /deals and the addresses of its dialogs (acrm/deals/DealList.tsx): the board, and over it a deal, its form or a new
// deal, each open or not (lib/deal-dialogs.ts).
import { computed, state } from '@markless/core';
import { DealsBoard } from './board.tsrx';
import { DealCreate } from './deal-create.tsrx';
import { DealEdit } from './deal-edit.tsrx';
import { DealShow } from './deal-show.tsrx';
import { Layout } from '../layout.tsrx';
import { identity } from '../../lib/data.ts';
import { dealDialog, dealDialogs, dialogOpen, type DealDialog } from '../../lib/deal-dialogs.ts';
import type { DealCard } from '../../lib/deals.ts';

export function DealsPage({ path, search }: { path: string; search: string }) @{
	const page = computed(async () => ({ me: (await identity())! }));
	const first = dealDialog(path);
	let kind = state<string>(first.kind);
	let id = state(first.id);
	let card = state<DealCard | null>(null);
	/** Opened in the browser: the server's page is on its way. */
	let opening = state(false);
	const show = async (event: Event) => {
		const next = (event as CustomEvent<DealDialog>).detail;
		// The one that was open has been taken away by hand (closeDealDialog): it is made anew.
		if (kind && !dialogOpen()) {
			kind = '';
			await new Promise((drawn) => requestAnimationFrame(drawn));
		}
		id = next.id;
		card = next.card ?? null;
		opening = true;
		kind = next.kind;
	};

	@try {
		<>
			<Layout path={path} me={page.me}>
				<DealsBoard search={search} path={path} />
			</Layout>
			<div id="deal-dialogs" style="display: contents;" attach={dealDialogs} onDealdialog={show}>
				@if (kind === 'show') {
					<DealShow dealId={id} card={card} />
				}
				@if (kind === 'edit') {
					<DealEdit dealId={id} />
				}
				@if (kind === 'create') {
					<DealCreate opening={opening} />
				}
			</div>
		</>
	} @pending {
		<div id="root"></div>
	}
}
