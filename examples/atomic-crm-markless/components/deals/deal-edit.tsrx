// acrm/deals/DealEdit.tsx: the deal's inputs in a dialog over the board, titled "Deal <name>" with its company, Delete
// and "Back to deal". Saving updates the deal, says "Deal updated" and opens the deal's dialog.
import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { Avatar } from '../avatar.tsrx';
import { CircleXIcon } from '../icons/circle-x.tsrx';
import { SaveIcon } from '../icons/save.tsrx';
import { TrashIcon } from '../icons/trash.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { DealInputs } from './deal-inputs.tsrx';
import { deleted } from '../../lib/deleted.ts';
import { dealFromForm, dealMissing } from '../../lib/deal-form.ts';
import { notify, notifyInvalid } from '../../lib/notify.ts';
import { button, dialog } from '../../lib/ui.ts';
import { FORM_CONTENT, showChanged } from '../../lib/deal-dialogs.ts';
import { categoryLabels, compactMoney } from '../../lib/deals.ts';
import { listAddress } from '../../lib/list-memory.ts';
import { update } from '../../lib/data.ts';
import { dealForm } from '../../server/pages.ts';

const TOOLBAR = 'sticky flex pt-4 pb-4 md:pb-0 bottom-0 bg-linear-to-b from-transparent to-card to-10% flex-row justify-end gap-2';
const DELETE = 'h-9 cursor-pointer hover:bg-destructive/10! text-destructive! border-destructive! focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40';

export function DealEdit({ dealId }: { dealId: string }) @{
	const page = computed(async () => dealForm(Number(dealId)));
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
		const { id, categories, currency } = page.view;
		const deal = dealFromForm(form);
		saving = true;
		// The board behind shows it with the press, and as it was if the server refuses.
		showChanged(id, { title: deal.name as string, value: Number(deal.amount ?? 0), amount: compactMoney(Number(deal.amount ?? 0), currency), categories: categoryLabels(deal.categories as string[], categories) });
		try {
			await update('deals', id, deal);
			notify('resources.deals.updated');
			if (open) await navigate(`/deals/${id}/show`, { scroll: false });
		} catch (error) {
			showChanged(id, null);
			throw error;
		} finally {
			saving = false;
		}
	};
	const deleteDeal = () => {
		deleted('deals', [page.view.id]);
		close();
	};

	@if (open) {
	<div data-base-ui-portal="" data-slot="dialog-portal">
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={close}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content(FORM_CONTENT)} aria-labelledby="deal-edit-title" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
			@try {
				<>
				<h2 id="deal-edit-title" data-slot="dialog-title" class="leading-none font-medium pb-0">
					<div class="flex justify-between items-start">
						<div class="flex items-center gap-4">
							@if (page.view.hasCompany) {
								<span>
									<a href={`/companies/${page.view.companyId}/show`}>
										<Avatar src={page.view.companyLogo} logoOf={page.view.companyName} first={page.view.companyInitial} cls="w-10 h-10" fallbackCls="text-sm" />
									</a>
								</span>
							}
							<h2 class="text-xl font-semibold">{page.view.title}</h2>
						</div>
						<div class="flex gap-2 pr-12">
							<button type="button" tabindex="0" data-slot="button" aria-label="Delete" data-load-focus="" class={button('outline', 'default', DELETE)} onClick={deleteDeal}>
								<TrashIcon />
								Delete
							</button>
							<a class={button('outline', 'default', 'h-9')} href={`/deals/${page.view.id}/show`}>Back to deal</a>
						</div>
					</div>
				</h2>
				<form onSubmit={save}>
					<DealInputs deal={page.view.deal} companyName={page.view.companyName} contacts={page.view.contacts} stages={page.view.stages} categories={page.view.categories} />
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
				</>
			} @pending {
				<span></span>
			}
			<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={close}>
				<XIcon />
				<span class="sr-only">Close</span>
			</button>
		</div>
	</div>
	}
}
