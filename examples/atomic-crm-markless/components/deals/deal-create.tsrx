// acrm/deals/DealCreate.tsx with DealInputs.tsx: "Create Deal" in a dialog over the board. Saving creates the deal
// at index 0 of its stage for the signed-in user, moves the other deals of that stage down one (one update each, as
// the original), and goes back to the board. "Create <name>" in Contacts opens the contact sheet.
import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { ContactSheet } from '../contact-sheet.tsrx';
import { CircleXIcon } from '../icons/circle-x.tsrx';
import { SaveIcon } from '../icons/save.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { DealInputs } from './deal-inputs.tsrx';
import { notifyInvalid } from '../../lib/notify.ts';
import { create, getList, update } from '../../lib/data.ts';
import { dealFromForm, dealMissing } from '../../lib/deal-form.ts';
import { button, dialog } from '../../lib/ui.ts';
import { FORM_CONTENT } from '../../lib/deal-dialogs.ts';
import { listAddress } from '../../lib/list-memory.ts';
import { newDeal } from '../../server/pages.ts';

const TOOLBAR = 'sticky flex pt-4 pb-4 md:pb-0 bottom-0 bg-linear-to-b from-transparent to-card to-10% flex-row justify-end gap-2';

export function DealCreate() @{
	const page = computed(async () => newDeal());
	let open = state(true);
	const close = () => {
		open = false;
		void navigate(listAddress('/deals'), { scroll: false });
	};
	let saving = state(false);
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const missing = dealMissing(form);
		document.querySelector('[data-deal-inputs]')?.dispatchEvent(new CustomEvent('dealcheck', { detail: missing }));
		if (missing.length) {
			notifyInvalid();
			return;
		}
		saving = true;
		try {
			const deal = await create('deals', { ...dealFromForm(form), sales_id: page.me.id, index: 0 });
			const others = await getList('deals', { filter: { 'archived_at@is': null }, sort: { field: 'index', order: 'DESC' }, pagination: { page: 1, perPage: 100 } });
			await Promise.all(others.data.filter((d) => d.stage === deal.stage && d.id !== deal.id).map((d) => update('deals', d.id, { index: d.index + 1 })));
			close();
		} finally {
			saving = false;
		}
	};

	@if (open) {
	<div data-base-ui-portal="" data-slot="dialog-portal">
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={close}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content(FORM_CONTENT)} aria-labelledby="deal-create-title" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
			<h2 id="deal-create-title" data-slot="dialog-title" class="text-xl font-semibold">Create Deal</h2>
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
			<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={close}>
				<XIcon />
				<span class="sr-only">Close</span>
			</button>
		</div>
			@try {
				<ContactSheet sales={page.sales} meId={page.me.id} />
			} @pending {
				<span></span>
			}
	</div>
	}
}
