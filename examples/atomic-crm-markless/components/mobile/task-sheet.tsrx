// acrm/tasks/TaskCreateSheet.tsx: "Create task for <contact>" in a drawer, opened by `opentasksheet` (detail: the
// contact's id and name, from the mobile Create menu on a contact's page): description, due date (now), type.
// Saving creates the task, marks the contact seen, closes the drawer and shows the contact's tasks
// (/contacts/:id/show?tab=tasks). Mobile shows no notification.
import { computed, state } from '@markless/core';
import { navigate } from '@markless/router';
import { ContactPicker } from '../contact-picker.tsrx';
import { SaveIcon } from '../icons/save.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { SelectField } from '../select-field.tsrx';
import { notifyInvalid } from '../../lib/notify.ts';
import { configurationSoon } from '../../lib/configuration.ts';
import { create, update } from '../../lib/data.ts';
import { readAhead } from '../../lib/first-contacts.ts';
import { DRAWER_CLOSE, DRAWER_POPUP, DRAWER_SAVE } from '../../lib/drawer.ts';
import { field, fromLocalInput, toLocalInput } from '../../lib/forms.ts';
import { detached, refresh } from '../../lib/refresh.ts';
import { formLabel, input, textarea } from '../../lib/ui.ts';

const GUARD = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
const DATE = 'ra-input ra-input-due_date scheme-light dark:scheme-dark relative [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:opacity-100 appearance-none';

/** The drawer itself, mounted while the sheet is open (the original mounts it only then); the due date is now. */
function TaskSheetDrawer({ meId, contactId, title, due }: { meId: number; contactId: number; title: string; due: string }) @{
	/** No contact given: the form asks for one. State, not the prop: the build draws a component by a state only (LOG M1). */
	let asks = state(!contactId);
	const cfg = computed(async () => configurationSoon());
	let error = state(false);
	let dueError = state(false);
	let saving = state(false);
	const close = () => document.querySelector('[data-task-sheet]')?.dispatchEvent(new CustomEvent('sheetclose'));
	const save = (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const text = field(form, 'text').trim();
		error = !text;
		const dueDate = fromLocalInput(field(form, 'due_date'));
		dueError = !dueDate;
		// Asked for where the page is not a contact's (TaskFormContent.tsx: selectContact).
		const contact_id = contactId || Number(field(form, 'contact_id'));
		if (!contact_id) document.querySelector('[data-contact-picker="task-sheet-contact"]')?.dispatchEvent(new CustomEvent('pickererror'));
		if (!text || !dueDate || !contact_id) {
			notifyInvalid();
			return;
		}
		saving = true;
		detached(async () => {
			try {
				const task = await create('tasks', { text: field(form, 'text'), due_date: dueDate, type: field(form, 'type') || 'none', contact_id, sales_id: meId });
				await update('contacts', task.contact_id, { last_seen: new Date().toISOString() });
				close();
				if (contactId) await navigate(`/contacts/${contactId}/show?tab=tasks`);
				else await refresh();
			} finally {
				saving = false;
			}
		});
	};

	@try {
		<div data-base-ui-portal="" data-slot="drawer-portal">
			<div role="presentation" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
			<div data-open="" data-nested="" role="presentation" data-slot="drawer-viewport" data-modal="true" class="pointer-events-none fixed inset-0 z-50 select-none data-[modal=true]:pointer-events-auto">
				<span data-type="inside" aria-hidden="true" tabindex="0" style={GUARD}></span>
				<div data-open="" data-nested="" data-swipe-direction="down" role="dialog" tabindex="-1" data-slot="drawer-popup" data-swipe-axis="y" class={DRAWER_POPUP} aria-labelledby="task-sheet-heading" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
					<div data-drawer-content="" data-slot="drawer-content" class="flex min-h-0 flex-1 flex-col overflow-hidden overscroll-contain rounded-[inherit] transition-opacity duration-300 ease-[cubic-bezier(0.45,1.005,0,1.005)] select-text group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-swiping/drawer-popup:select-none">
						<form id="task-sheet-form" class="min-h-0 flex-1 flex flex-col" onSubmit={save}>
							<div class="box-content h-14 shrink-0 flex items-center pl-4 pr-13 border-b">
								<h2 id="task-sheet-heading" data-slot="drawer-title" class="font-medium text-foreground min-w-0 flex-1 truncate">
									<span class="text-xl font-semibold truncate">{title}</span>
								</h2>
							</div>
							<div class="flex-1 overflow-y-auto flex flex-col gap-3 p-4 pb-4!">
								<div class="flex flex-col gap-4">
									<div data-slot="form-item" class="grid gap-2 m-0" role="group">
										<label data-slot="form-label" class={formLabel()} data-error={error ? 'true' : 'false'} for="task-sheet-text"><span>Description<span aria-hidden="true">{'\u2009*'}</span></span></label>
										<textarea id="task-sheet-text" data-slot="form-control" class={textarea()} data-autofocus="true" name="text" aria-invalid={error ? 'true' : 'false'}></textarea>
										@if (error) {
											<p class="text-sm text-destructive">Required</p>
										}
									</div>
									@if (asks) {
										<ContactPicker id="task-sheet-contact" name="contact_id" text="Contact" />
									}
									<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
										<div data-slot="form-item" class="grid gap-2" role="group">
											<label data-slot="form-label" class={formLabel()} data-error={dueError ? 'true' : 'false'} for="task-sheet-due"><span>Due date<span aria-hidden="true">{'\u2009*'}</span></span></label>
											<input id="task-sheet-due" data-slot="form-control" aria-invalid={dueError ? 'true' : 'false'} class={input(DATE)} type="datetime-local" value={due} name="due_date" />
											@if (dueError) {
												<p class="text-sm text-destructive">Required</p>
											}
										</div>
										<SelectField id="task-sheet-type" name="type" text="Type" required={true} options={cfg.taskTypes} initial="none" cls="grid gap-2 w-full min-w-20" clearable={true} />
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
	} @pending {
		<span></span>
	}
}

export function TaskSheet({ meId }: { meId: number }) @{
	let open = state(false);
	let title = state('Create task');
	let contactId = state(0);
	let due = state('');
	const show = (event: Event) => {
		const detail = (event as CustomEvent<{ contactId?: number; contactName?: string } | null>).detail ?? {};
		contactId = detail.contactId ?? 0;
		title = detail.contactName ? `Create task for ${detail.contactName}` : 'Create task';
		due = toLocalInput(new Date());
		open = true;
		if (!contactId) readAhead();
	};

	<span style="display: contents;" data-task-sheet="" onOpentasksheet={show} onSheetclose={() => (open = false)}>
		@if (open) {
			<TaskSheetDrawer meId={meId} contactId={contactId} title={title} due={due} />
		}
	</span>
}
