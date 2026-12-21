// acrm/tasks/AddTask.tsx: the "Create task" dialog, opened by an `opentask` event on its element (from a contact's
// "Add task" or the dashboard's +): description, due date, type. Saving creates the task, marks the contact seen
// now, says "Task added" and shows the page again.
import { state } from '@markless/core';
import { SaveIcon, XIcon } from './icons.tsrx';
import { ContactPicker } from './contact-picker.tsrx';
import { SelectField } from './select-field.tsrx';
import { create, update } from '../lib/data.ts';
import { field, fromLocalInput, setSelect, toLocalInput } from '../lib/forms.ts';
import { notify, notifyInvalid } from '../lib/notify.ts';
import { refresh } from '../lib/refresh.ts';
import type { Labeled } from '../lib/config.ts';
import { button, formLabel, textarea, input } from '../lib/ui.ts';

const DIALOG = 'fixed left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 gap-6 rounded-xl bg-popover p-6 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-md data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 lg:max-w-xl overflow-y-auto max-h-9/10 top-1/20 translate-y-0';
const DATE = 'ra-input ra-input-due_date scheme-light dark:scheme-dark relative [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:opacity-100 appearance-none';

export function AddTask({ meId, taskTypes, pickContact }: { meId: number; taskTypes: Labeled[]; pickContact: boolean }) @{
	let open = state(false);
	let contactId = state(0);
	let title = state('Create task');
	let due = state('');
	let error = state('');
	let dueError = state(false);
	let saving = state(false);
	const show = (event: Event) => {
		const detail = (event as CustomEvent<{ contactId?: number; contactName?: string }>).detail ?? {};
		contactId = detail.contactId ?? 0;
		title = detail.contactName ? `Create task for ${detail.contactName}` : 'Create task';
		due = toLocalInput(new Date());
		error = '';
		dueError = false;
		open = true;
		const form = document.getElementById('add-task-form') as HTMLFormElement | null;
		form?.reset();
		// The reset empties the date, and `due` writes it only when it changes: opened twice in a minute, it does not.
		const date = form?.elements.namedItem('due_date') as HTMLInputElement | null | undefined;
		if (date) date.value = due;
		setSelect('add-task-type', 'none');
		document.querySelector('[data-contact-picker="add-task-contact"]')?.dispatchEvent(new CustomEvent('pickerreset'));
		requestAnimationFrame(() => (document.querySelector('#add-task-form textarea') as HTMLTextAreaElement | null)?.focus());
	};
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const text = field(form, 'text').trim();
		const contact = pickContact ? Number(field(form, 'contact_id')) : contactId;
		error = text ? '' : 'Required';
		if (!contact) document.querySelector('[data-contact-picker="add-task-contact"]')?.dispatchEvent(new CustomEvent('pickererror'));
		const dueDate = fromLocalInput(field(form, 'due_date'));
		dueError = !dueDate;
		if (!text || !contact || !dueDate) {
			notifyInvalid();
			return;
		}
		saving = true;
		try {
			const task = await create('tasks', { text, due_date: dueDate, type: field(form, 'type') || 'none', contact_id: contact, sales_id: meId });
			open = false;
			await update('contacts', task.contact_id, { last_seen: new Date().toISOString() });
			notify('resources.tasks.added');
			await refresh();
		} finally {
			saving = false;
		}
	};

	<div data-task-creator="" style="display: contents;" onOpentask={show}>
		<div data-base-ui-portal="" data-slot="dialog-portal" hidden={!open}>
			<div role="presentation" data-base-ui-inert="" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
			<div data-open="" role="presentation" data-slot="dialog-overlay" class="fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" aria-hidden="true" data-base-ui-inert="" style="user-select: none;" onClick={() => (open = false)}></div>
			<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={DIALOG} aria-labelledby="add-task-title" style="--nested-dialogs: 0;" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (open = false)}>
				<form class="flex flex-col gap-4" id="add-task-form" onSubmit={save}>
					<div data-slot="dialog-header" class="flex flex-col gap-2">
						<h2 id="add-task-title" data-slot="dialog-title" class="leading-none font-medium">{title}</h2>
					</div>
					<div class="flex flex-col gap-4">
						<div data-slot="form-item" class="grid gap-2 m-0" role="group">
							<label data-slot="form-label" class={formLabel()} data-error={error ? 'true' : 'false'} for="add-task-text">
								<span>Description<span aria-hidden="true">{'\u2009*'}</span></span>
							</label>
							<textarea id="add-task-text" data-slot="form-control" class={textarea()} data-autofocus="true" name="text" aria-invalid={error ? 'true' : 'false'}></textarea>
							<p class="text-sm text-destructive" hidden={!error}>{error}</p>
						</div>
						@if (pickContact) {
							<ContactPicker id="add-task-contact" name="contact_id" text="Contact" />
						}
						<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
							<div data-slot="form-item" class="grid gap-2" role="group">
								<label data-slot="form-label" class={formLabel()} data-error={dueError ? 'true' : 'false'} for="add-task-due">
									<span>Due date<span aria-hidden="true">{'\u2009*'}</span></span>
								</label>
								<input id="add-task-due" data-slot="form-control" aria-invalid={dueError ? 'true' : 'false'} class={input(DATE)} type="datetime-local" value={due} name="due_date" />
								<p class="text-sm text-destructive" hidden={!dueError}>Required</p>
							</div>
							<SelectField id="add-task-type" name="type" text="Type" required={true} options={taskTypes} initial="none" />
						</div>
					</div>
					<div data-slot="dialog-footer" class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end w-full justify-end">
						<button type="submit" tabindex="0" data-slot="button" disabled={saving} class={button('default', 'default', 'cursor-pointer')}>
							<SaveIcon cls="h-4 w-4" />
							Save
						</button>
					</div>
				</form>
				<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={() => (open = false)}>
					<XIcon />
					<span class="sr-only">Close</span>
				</button>
			</div>
		</div>
	</div>
}
