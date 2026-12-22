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
import { remove, update } from '../../lib/data.ts';
import { dealFromForm, dealMissing } from '../../lib/deal-form.ts';
import { dealEditView } from '../../lib/deals.ts';
import { notify, notifyInvalid } from '../../lib/notify.ts';
import { button, dialog } from '../../lib/ui.ts';
import { listAddress } from '../../lib/list-memory.ts';

const CONTENT = 'lg:max-w-4xl overflow-y-auto max-h-9/10 top-1/20 translate-y-0';
const TOOLBAR = 'sticky flex pt-4 pb-4 md:pb-0 bottom-0 bg-linear-to-b from-transparent to-card to-10% flex-row justify-end gap-2';
const DELETE = 'h-9 cursor-pointer hover:bg-destructive/10! text-destructive! border-destructive! focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40';

export function DealEdit({ dealId }: { dealId: string }) @{
	const page = computed(async () => ({ view: await dealEditView(Number(dealId)) }));
	let saving = state(false);
	const close = () => void navigate(listAddress('/deals'), { scroll: false });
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
			await update('deals', page.view.id, dealFromForm(form));
			notify('resources.deals.updated');
			await navigate(`/deals/${page.view.id}/show`, { scroll: false });
		} finally {
			saving = false;
		}
	};
	const deleteDeal = () => {
		notify('ra.notification.deleted', { messageArgs: { smart_count: 1 }, undoable: true, commit: () => remove('deals', page.view.id) });
		void navigate(listAddress('/deals'), { scroll: false });
	};

	<div data-base-ui-portal="" data-slot="dialog-portal">
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={close}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content(CONTENT)} aria-labelledby="deal-edit-title" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
			@try {
				<>
				<h2 id="deal-edit-title" data-slot="dialog-title" class="leading-none font-medium pb-0">
					<div class="flex justify-between items-start">
						<div class="flex items-center gap-4">
							@if (page.view.hasCompany) {
								<span>
									<a href={`/companies/${page.view.companyId}/show`}>
										<Avatar src={page.view.companyLogo} first={page.view.companyInitial} cls="w-10 h-10" fallbackCls="text-sm" />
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
						<button type="submit" tabindex="0" data-slot="button" disabled={saving} class={button('default', 'default', 'cursor-pointer')}>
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
