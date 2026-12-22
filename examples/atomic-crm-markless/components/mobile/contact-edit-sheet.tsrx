// acrm/contacts/ContactEditSheet.tsx in misc/EditSheet.tsx: on a phone a contact is edited in a drawer over its page, with
// Delete in the title's menu. Opened by `opencontactedit` on [data-contact-edit]. Saving says nothing but a failure (the
// original's phone keeps quiet about saves) and shows the contact as saved.
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { ContactInputs } from '../contact-inputs.tsrx';
import { EllipsisVerticalIcon } from '../icons/ellipsis-vertical.tsrx';
import { SaveIcon } from '../icons/save.tsrx';
import { Trash2Icon } from '../icons/trash-2.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { placePopup } from '../../lib/behaviors.ts';
import { checkContact } from '../../lib/contact-form.ts';
import { getOne, update, type Row } from '../../lib/data.ts';
import { deleted } from '../../lib/deleted.ts';
import { DRAWER_CLOSE, DRAWER_POPUP, DRAWER_SAVE } from '../../lib/drawer.ts';
import { listAddress } from '../../lib/list-memory.ts';
import { notify, notifyInvalid } from '../../lib/notify.ts';
import { pictureFromForm } from '../../lib/picture.ts';
import { refresh } from '../../lib/refresh.ts';
import { activeSales } from '../../lib/sales.ts';
import { button, menu } from '../../lib/ui.ts';

const FORM_ID = 'contact-edit-sheet';
const GUARD = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
const close = () => document.querySelector('[data-contact-edit]')?.dispatchEvent(new CustomEvent('sheetclose'));

/** The drawer itself, mounted while the sheet is open. */
function ContactEditDrawer({ sales, meId, contact, companyName, title }: { sales: { value: string; label: string }[]; meId: number; contact: Row; companyName: string; title: string }) @{
	let id = state(contact.id as number);
	let saving = state(false);
	let menuOpen = state(false);
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const record = checkContact(form, FORM_ID);
		if (!record) {
			notifyInvalid();
			return;
		}
		saving = true;
		try {
			const avatar = await pictureFromForm(form, 'avatar');
			await update('contacts', id, avatar === undefined ? record : { ...record, avatar });
			close();
			await refresh();
		} catch (error) {
			notify((error as Error).message || 'ra.notification.http_error', { type: 'error' });
		} finally {
			saving = false;
		}
	};
	const destroy = () => {
		const gone = id;
		menuOpen = false;
		close();
		deleted('contacts', [gone], { list: '/contacts' });
		void navigate(listAddress('/contacts'));
	};

	<div data-base-ui-portal="" data-slot="drawer-portal">
		<div role="presentation" aria-hidden="true" class="fixed inset-0 z-50 bg-black/10" style="z-index: 51;" onClick={() => close()}></div>
		<div data-open="" data-nested="" role="presentation" data-slot="drawer-viewport" data-modal="true" style="z-index: 51;" class="pointer-events-none fixed inset-0 z-50 select-none data-[modal=true]:pointer-events-auto">
			<span data-type="inside" aria-hidden="true" tabindex="0" style={GUARD}></span>
			<div data-open="" data-nested="" data-swipe-direction="down" role="dialog" tabindex="-1" data-slot="drawer-popup" data-swipe-axis="y" class={DRAWER_POPUP} aria-labelledby="contact-edit-heading" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
				<div data-drawer-content="" data-slot="drawer-content" class="flex min-h-0 flex-1 flex-col overflow-hidden overscroll-contain rounded-[inherit] transition-opacity duration-300 ease-[cubic-bezier(0.45,1.005,0,1.005)] select-text group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-swiping/drawer-popup:select-none">
					<form id={FORM_ID} class="min-h-0 flex-1 flex flex-col" onSubmit={save}>
						<div class="box-content h-14 shrink-0 flex items-center pl-4 pr-13 border-b">
							<h2 id="contact-edit-heading" data-slot="drawer-title" class="font-medium text-foreground min-w-0 flex-1 truncate">
								<span class="text-xl font-semibold">{title}</span>
							</h2>
							<div class="shrink-0">
								<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" id="contact-edit-menu" aria-haspopup="menu" aria-expanded={menuOpen ? 'true' : 'false'} class={button('ghost', 'icon', 'rounded-full')} onClick={() => {
									menuOpen = !menuOpen;
									if (menuOpen) placePopup('contact-edit-menu', 'contact-edit-menu-pos', 'bottom', 'end');
								}}>
									<EllipsisVerticalIcon cls="size-5" />
									<span class="sr-only">Open menu</span>
								</button>
							</div>
						</div>
						<div class="flex-1 overflow-y-auto flex flex-col gap-3 p-4 pb-4!">
							<ContactInputs contact={contact} sales={sales} companyName={companyName} meId={meId} formId={FORM_ID} />
						</div>
						<div class="mt-auto border-t flex flex-row w-full gap-4 p-4">
							<button type="submit" tabindex="0" data-slot="button" class={DRAWER_SAVE} disabled={saving} data-disabled={saving ? '' : undefined}>
								<SaveIcon cls="h-4 w-4" />
								Save
							</button>
						</div>
					</form>
					<button type="button" tabindex="0" data-slot="drawer-close" class={DRAWER_CLOSE} onClick={() => close()}>
						<XIcon cls="size-5" />
						<span class="sr-only">Close</span>
					</button>
				</div>
			</div>
		</div>
		@if (menuOpen) {
			<div data-base-ui-portal="" style="position: fixed; top: 0px; left: 0px; z-index: 52;">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 1;" onClick={() => (menuOpen = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="contact-edit-menu-pos">
					<div data-open="" tabindex="-1" role="menu" aria-labelledby="contact-edit-menu" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (menuOpen = false)}>
						<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="destructive" class={menu.item('text-destructive h-12 md:h-8 px-4 md:px-2 text-base md:text-sm')} onClick={destroy}>
							<Trash2Icon />
							Delete
						</div>
					</div>
				</div>
			</div>
		}
	</div>
}

export function ContactEditSheet({ contactId, meId }: { contactId: number; meId: number }) @{
	let open = state(false);
	let contact = state<Row>({});
	let sales = state<{ value: string; label: string }[]>([]);
	let companyName = state('');
	let title = state('');
	const show = async () => {
		const [row, people] = await Promise.all([getOne('contacts', contactId), activeSales()]);
		const company = row.company_id != null ? await getOne('companies', row.company_id).catch(() => null) : null;
		contact = row;
		sales = people;
		companyName = company ? String(company.name) : '';
		title = `Contact ${row.first_name ?? ''} ${row.last_name ?? ''}`;
		open = true;
	};

	<span style="display: contents;" data-contact-edit="" onOpencontactedit={() => void show()} onSheetclose={() => (open = false)}>
		@if (open) {
			<ContactEditDrawer sales={sales} meId={meId} contact={contact} companyName={companyName} title={title} />
		}
	</span>
}
