// /deals and the addresses of its dialogs (acrm/deals/DealList.tsx): the board, and over it a deal, its form or a new
// deal, each open or not (lib/deal-dialogs.ts).
import { computed, state } from '@markless/core';
import { DealsBoard } from './board.tsrx';
import { DealCreate } from './deal-create.tsrx';
import { DealEdit } from './deal-edit.tsrx';
import { DealShow } from './deal-show.tsrx';
import { Layout } from '../layout.tsrx';
import { configuration } from '../../lib/configuration.ts';
import { identity } from '../../lib/data.ts';
import { dealDialog, dealDialogs, type DealDialog } from '../../lib/deal-dialogs.ts';
import type { DealCard } from '../../lib/deals.ts';
import { activeSales } from '../../lib/sales.ts';

export function DealsPage({ path, search }: { path: string; search: string }) @{
	const page = computed(async () => {
		const [me, sales, cfg] = await Promise.all([identity(), activeSales(), configuration()]);
		return { me: me!, sales, stages: cfg.dealStages, categories: cfg.dealCategories };
	});
	const first = dealDialog(path);
	let kind = state<string>(first.kind);
	let id = state(first.id);
	let card = state<DealCard | null>(null);
	/** Opened in the browser: the server's page is on its way. */
	let opening = state(false);
	const show = (event: Event) => {
		const next = (event as CustomEvent<DealDialog>).detail;
		id = next.id;
		card = next.card ?? null;
		opening = true;
		kind = next.kind;
	};

	@try {
		<>
			<Layout path={path} me={page.me}>
				<DealsBoard search={search} behind={path !== '/deals'} />
			</Layout>
			<div id="deal-dialogs" style="display: contents;" attach={dealDialogs} onDealdialog={show}>
				@if (kind === 'show') {
					<DealShow dealId={id} meId={page.me.id} card={card} />
				}
				@if (kind === 'edit') {
					<DealEdit dealId={id} />
				}
				@if (kind === 'create') {
					<DealCreate opening={opening} meId={page.me.id} sales={page.sales} stages={page.stages} categories={page.categories} />
				}
			</div>
		</>
	} @pending {
		<div id="root"></div>
	}
}
