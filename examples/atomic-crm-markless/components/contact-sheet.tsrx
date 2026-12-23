// acrm/contacts/ContactCreateSheet.tsx in misc/CreateSheet.tsx: "New Contact" in a drawer over the page, opened by
// `opencontactsheet` (detail: the typed name, the company to preset, and the contacts input to add the new contact
// to, from the deal form; nothing, from the mobile Create menu and stepper). Saving creates the contact (first and
// last seen now, no tags) and closes the drawer; then the deal form's input gets `contactadd`, or, without one, the
// contact's page opens (CreateSheet's redirect "show"). The fields are prefilled through the form, as the form
// library does it.
import { detached } from '../lib/refresh.ts';
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { ContactInputs } from './contact-inputs.tsrx';
import { checkContact } from '../lib/contact-form.ts';
import { SaveIcon } from './icons/save.tsrx';
import { XIcon } from './icons/x.tsrx';
import { create, getOne, type Row } from '../lib/data.ts';
import { contactPosition } from '../lib/deals.ts';
import { DRAWER_CLOSE, DRAWER_POPUP, DRAWER_SAVE } from '../lib/drawer.ts';
import { notify, notifyInvalid } from '../lib/notify.ts';
import { pictureFromForm } from '../lib/picture.ts';

const FORM_ID = 'contact-sheet';
const GUARD = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';

interface Request {
	readonly name: string;
	readonly companyId: number | null;
	readonly target: string;
}

/** The drawer itself, mounted while the sheet is open (the original mounts it only then). */
function ContactSheetDrawer({ sales, meId, initial, companyName, target }: { sales: { value: string; label: string }[]; meId: number; initial: Row; companyName: string; target: string }) @{
	let saving = state(false);
	const close = () => document.querySelector('[data-contact-sheet]')?.dispatchEvent(new CustomEvent('sheetclose'));
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const record = checkContact(form, FORM_ID);
		if (!record) {
			notifyInvalid();
			return;
		}
		saving = true;
		detached(async () => {
			try {
				const now = new Date().toISOString();
				const avatar = await pictureFromForm(form, 'avatar');
				const contact = await create('contacts', { ...record, ...(avatar === undefined ? {} : { avatar }), first_name: record.first_name.trim(), last_name: record.last_name.trim(), first_seen: now, last_seen: now, tags: [] });
				const summary = await getOne('contacts_summary', contact.id).catch(() => contact);
				notify('ra.notification.created', { messageArgs: { smart_count: 1 } });
				close();
				if (!target) {
					await navigate(`/contacts/${contact.id}/show`);
					return;
				}
				document.querySelector(`[data-contacts-input="${target}"]`)?.dispatchEvent(
					new CustomEvent('contactadd', {
						detail: {
							id: contact.id,
							name: `${contact.first_name} ${contact.last_name}`,
							first: String(contact.first_name ?? '').charAt(0).toUpperCase(),
							last: String(contact.last_name ?? '').charAt(0).toUpperCase(),
							avatar: null,
							position: contactPosition(summary),
						},
					}),
				);
			} finally {
				saving = false;
			}
		});
	};

	<div data-base-ui-portal="" data-slot="drawer-portal">
		<div role="presentation" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
		<div data-open="" data-nested="" role="presentation" data-slot="drawer-viewport" data-modal="true" class="pointer-events-none fixed inset-0 z-50 select-none data-[modal=true]:pointer-events-auto">
			<span data-type="inside" aria-hidden="true" tabindex="0" style={GUARD}></span>
			<div data-open="" data-nested="" data-swipe-direction="down" role="dialog" tabindex="-1" data-slot="drawer-popup" data-swipe-axis="y" class={DRAWER_POPUP} aria-labelledby="contact-sheet-heading" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
				<div data-drawer-content="" data-slot="drawer-content" class="flex min-h-0 flex-1 flex-col overflow-hidden overscroll-contain rounded-[inherit] transition-opacity duration-300 ease-[cubic-bezier(0.45,1.005,0,1.005)] select-text group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-swiping/drawer-popup:select-none">
					<form id={FORM_ID} class="min-h-0 flex-1 flex flex-col" onSubmit={save}>
						<div class="box-content h-14 shrink-0 flex items-center pl-4 pr-13 border-b">
							<h2 id="contact-sheet-heading" data-slot="drawer-title" class="font-medium text-foreground min-w-0 flex-1 truncate">
								<span class="text-xl font-semibold">New Contact</span>
							</h2>
						</div>
						<div class="flex-1 overflow-y-auto flex flex-col gap-3 p-4 pb-4!">
							<ContactInputs contact={initial} sales={sales} companyName={companyName} meId={meId} formId={FORM_ID} />
						</div>
						<div class="mt-auto border-t flex flex-row w-full gap-4 p-4">
							<button type="submit" tabindex="0" data-slot="button" class={DRAWER_SAVE} disabled={saving} data-disabled={saving ? '' : undefined}>
								<SaveIcon cls="h-4 w-4" />
								Save
							</button>
						</div>
					</form>
					<button type="button" tabindex="0" data-slot="drawer-close" class={DRAWER_CLOSE} onClick={close}>
						<XIcon cls="size-5" />
						<span class="sr-only">Close</span>
					</button>
				</div>
			</div>
		</div>
	</div>
}

export function ContactSheet({ sales, meId }: { sales: { value: string; label: string }[]; meId: number }) @{
	let open = state(false);
	let initial = state<Row>({});
	let companyName = state('');
	let target = state('');
	const show = async (event: Event) => {
		const req: Request = (event as CustomEvent<Request | null>).detail ?? { name: '', companyId: null, target: '' };
		const [first, ...rest] = (req.name ?? '').trim().split(/\s+/);
		const company = req.companyId != null ? await getOne('companies', req.companyId).catch(() => null) : null;
		initial = { first_name: first ?? '', last_name: rest.join(' '), company_id: company ? company.id : null };
		companyName = company ? String(company.name) : '';
		target = req.target;
		open = true;
	};

	<span style="display: contents;" data-contact-sheet="" onOpencontactsheet={(event: Event) => void show(event)} onSheetclose={() => (open = false)}>
		@if (open) {
			<ContactSheetDrawer sales={sales} meId={meId} initial={initial} companyName={companyName} target={target} />
		}
	</span>
}
