// acrm/notes/NoteCreateSheet.tsx with NoteInputsMobile.tsx: "Create note for <contact>" in a drawer, opened by
// `opennotesheet` (detail: the contact's id and name, from the mobile Create menu on a contact's page or the
// stepper). Saving creates the note now, by the signed-in user, with the contact's status, marks the contact seen,
// closes the drawer and opens the note (/contacts/:id/notes/:noteId).
import { detached } from '../../lib/refresh.ts';
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { ContactPicker } from '../contact-picker.tsrx';
import { SaveIcon } from '../icons/save.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { notifyInvalid } from '../../lib/notify.ts';
import { create, getOne, update } from '../../lib/data.ts';
import { readAhead } from '../../lib/first-contacts.ts';
import { DRAWER_CLOSE, DRAWER_POPUP, DRAWER_SAVE } from '../../lib/drawer.ts';
import { field } from '../../lib/forms.ts';

const GUARD = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';

/** The drawer itself, mounted while the sheet is open (the original mounts it only then). */
function NoteSheetDrawer({ meId, contactId, title }: { meId: number; contactId: number; title: string }) @{
	/** No contact given: the form asks for one. Hidden otherwise, not in an `@if`: that fails at run time here (LOG M29). */
	let asks = state(!contactId);
	let error = state(false);
	let saving = state(false);
	const close = () => document.querySelector('[data-note-sheet]')?.dispatchEvent(new CustomEvent('sheetclose'));
	const save = (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const text = field(form, 'text').trim();
		error = !text;
		const contact_id = contactId || Number(field(form, 'contact_id'));
		if (!contact_id) document.querySelector('[data-contact-picker="note-sheet-contact"]')?.dispatchEvent(new CustomEvent('pickererror'));
		if (!text || !contact_id) {
			notifyInvalid();
			return;
		}
		saving = true;
		detached(async () => {
			try {
				const contact = await getOne('contacts', contact_id);
				const note = await create('contact_notes', { text: field(form, 'text'), contact_id, sales_id: meId, date: new Date().toISOString(), status: contact.status ?? null });
				await update('contacts', contact_id, { last_seen: new Date().toISOString(), status: note.status });
				close();
				await navigate(`/contacts/${contact_id}/notes/${note.id}`);
			} finally {
				saving = false;
			}
		});
	};

	<div data-base-ui-portal="" data-slot="drawer-portal">
		<div role="presentation" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
		<div data-open="" data-nested="" role="presentation" data-slot="drawer-viewport" data-modal="true" class="pointer-events-none fixed inset-0 z-50 select-none data-[modal=true]:pointer-events-auto">
			<span data-type="inside" aria-hidden="true" tabindex="0" style={GUARD}></span>
			<div data-open="" data-nested="" data-swipe-direction="down" role="dialog" tabindex="-1" data-slot="drawer-popup" data-swipe-axis="y" class={DRAWER_POPUP} aria-labelledby="note-sheet-heading" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
				<div data-drawer-content="" data-slot="drawer-content" class="flex min-h-0 flex-1 flex-col overflow-hidden overscroll-contain rounded-[inherit] transition-opacity duration-300 ease-[cubic-bezier(0.45,1.005,0,1.005)] select-text group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-swiping/drawer-popup:select-none">
					<form id="note-sheet-form" class="min-h-0 flex-1 flex flex-col" onSubmit={save}>
						<div class="box-content h-14 shrink-0 flex items-center pl-4 pr-13 border-b">
							<h2 id="note-sheet-heading" data-slot="drawer-title" class="font-medium text-foreground min-w-0 flex-1 truncate">
								<span class="text-xl font-semibold truncate">{title}</span>
							</h2>
						</div>
						<div class="flex-1 overflow-y-auto flex flex-col gap-3 p-4 pb-4!">
							<div class="flex flex-col flex-1 -m-4">
								<div class="flex-1 flex flex-col">
									<textarea name="text" data-autofocus="true" placeholder="Add a note" class="flex-1 min-h-0 resize-none bg-background p-4 outline-none text-base"></textarea>
									@if (error) {
										<p class="px-4 text-sm text-destructive">Required</p>
									}
								</div>
								<div hidden={!asks} class="px-4 py-4">
									<ContactPicker id="note-sheet-contact" name="contact_id" text="Contact" />
								</div>
							</div>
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

export function NoteSheet({ meId }: { meId: number }) @{
	let open = state(false);
	let title = state('Create note');
	let contactId = state(0);
	const show = (event: Event) => {
		const detail = (event as CustomEvent<{ contactId?: number; contactName?: string } | null>).detail ?? {};
		contactId = detail.contactId ?? 0;
		title = detail.contactName ? `Create note for ${detail.contactName}` : 'Create note';
		open = true;
		if (!contactId) readAhead();
	};

	<span style="display: contents;" data-note-sheet="" onOpennotesheet={show} onSheetclose={() => (open = false)}>
		@if (open) {
			<NoteSheetDrawer meId={meId} contactId={contactId} title={title} />
		}
	</span>
}
