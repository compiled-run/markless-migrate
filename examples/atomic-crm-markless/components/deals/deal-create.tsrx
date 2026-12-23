// acrm/deals/DealCreate.tsx with DealInputs.tsx: "Create Deal" in a dialog over the board. Saving creates the deal
// at index 0 of its stage for the signed-in user, moves the other deals of that stage down one (one update each, as
// the original), and goes back to the board. "Create <name>" in Contacts opens the contact sheet.
import { computed, state } from '@markless/core';
import { ContactSheet } from '../contact-sheet.tsrx';
import { CircleXIcon } from '../icons/circle-x.tsrx';
import { SaveIcon } from '../icons/save.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { DealInputs } from './deal-inputs.tsrx';
import { notifyInvalid } from '../../lib/notify.ts';
import { create, getList, identity, update } from '../../lib/data.ts';
import { dealFromForm, dealMissing } from '../../lib/deal-form.ts';
import { configuration } from '../../lib/configuration.ts';
import { activeSales } from '../../lib/sales.ts';
import { button, dialog } from '../../lib/ui.ts';
import { closeDealDialog } from '../../lib/deal-dialogs.ts';
import { detached, refresh } from '../../lib/refresh.ts';

const CONTENT = 'lg:max-w-4xl overflow-y-auto max-h-9/10 top-1/20 translate-y-0';
const TOOLBAR = 'sticky flex pt-4 pb-4 md:pb-0 bottom-0 bg-linear-to-b from-transparent to-card to-10% flex-row justify-end gap-2';

export function DealCreate({ opening }: { opening: boolean }) @{
	const page = computed(async () => {
		const [me, sales, cfg] = await Promise.all([identity(), activeSales(), configuration()]);
		return { me: me!, sales, stages: cfg.dealStages, categories: cfg.dealCategories };
	});
	/** Opened from the board: the title, until the server's form takes this dialog's place. */
	let empty = state(opening);
	let saving = state(false);
	// Nothing pressed after it is heard until a promise a handler returns has settled: this one is let go of.
	const close = () => void closeDealDialog();
	const save = (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const missing = dealMissing(form);
		document.querySelector('[data-deal-inputs]')?.dispatchEvent(new CustomEvent('dealcheck', { detail: missing }));
		if (missing.length) {
			notifyInvalid();
			return;
		}
		saving = true;
		detached(async () => {
			try {
				const deal = await create('deals', { ...dealFromForm(form), sales_id: page.me.id, index: 0 });
				const others = await getList('deals', { filter: { 'archived_at@is': null }, sort: { field: 'index', order: 'DESC' }, pagination: { page: 1, perPage: 100 } });
				await Promise.all(others.data.filter((d) => d.stage === deal.stage && d.id !== deal.id).map((d) => update('deals', d.id, { index: d.index + 1 })));
				void closeDealDialog().then(() => refresh());
			} finally {
				saving = false;
			}
		});
	};

	<div data-base-ui-portal="" data-slot="dialog-portal">
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={close}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content(CONTENT)} aria-labelledby="deal-create-title" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
			<h2 id="deal-create-title" data-slot="dialog-title" class="text-xl font-semibold">Create Deal</h2>
			@if (!empty) {
				@try {
					<form onSubmit={save}>
						<DealInputs deal={{}} companyName="" contacts={[]} stages={page.stages} categories={page.categories} />
						<div role="toolbar" class={TOOLBAR}>
							<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'default', 'cursor-pointer')} onClick={close}>
								<CircleXIcon />
								Cancel
							</button>
							<button type="submit" tabindex="0" data-slot="button" disabled={saving} data-disabled={saving ? '' : undefined} class={button('default', 'default', 'cursor-pointer')}>
								<SaveIcon cls="h-4 w-4" />
								Save
							</button>
						</div>
					</form>
				} @pending {
					<span></span>
				}
			}
			<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={close}>
				<XIcon />
				<span class="sr-only">Close</span>
			</button>
		</div>
		@if (!empty) {
			@try {
				<ContactSheet sales={page.sales} meId={page.me.id} />
			} @pending {
				<span></span>
			}
		}
	</div>
}
