// acrm/misc/EditSheet.tsx in a drawer, for the phone's two edit forms: tasks/TaskEditSheet.tsx ("Edit task for
// <contact>") and notes/NoteEditSheet.tsx ("Edit note for <contact>", with Delete in its menu). Each is mounted while
// open and asks to be closed with a bubbling `editorclose`. They are drawn inside the page, so they are lifted over
// the bottom navigation, which comes after it.
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { EllipsisVerticalIcon } from '../icons/ellipsis-vertical.tsrx';
import { SaveIcon } from '../icons/save.tsrx';
import { Trash2Icon } from '../icons/trash-2.tsrx';
import { XIcon } from '../icons/x.tsrx';
import { SelectField } from '../select-field.tsrx';
import type { Labeled } from '../../lib/config.ts';
import { update, type Row } from '../../lib/data.ts';
import { deleted } from '../../lib/deleted.ts';
import { DRAWER_CLOSE, DRAWER_POPUP, DRAWER_SAVE } from '../../lib/drawer.ts';
import { field, fromLocalInput, toLocalInput } from '../../lib/forms.ts';
import { notifyInvalid } from '../../lib/notify.ts';
import { placePopup } from '../../lib/popups.ts';
import { refresh } from '../../lib/refresh.ts';
import { button, formLabel, input, menu, textarea } from '../../lib/ui.ts';

const DATE = 'ra-input ra-input-due_date scheme-light dark:scheme-dark relative [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:opacity-100 appearance-none';
const CONTENT = 'flex min-h-0 flex-1 flex-col overflow-hidden overscroll-contain rounded-[inherit] transition-opacity duration-300 ease-[cubic-bezier(0.45,1.005,0,1.005)] select-text';
const VIEWPORT = 'pointer-events-none fixed inset-0 z-50 select-none data-[modal=true]:pointer-events-auto';
// From the drawer, not from what was pressed: a menu's item goes as its menu closes.
const close = (event: Event) => (event.target as Element).closest('[data-slot="drawer-portal"]')!.dispatchEvent(new CustomEvent('editorclose', { bubbles: true }));

export function TaskEditDrawer({ task, taskTypes }: { task: Row; taskTypes: Labeled[] }) @{
	let taskContact = state(`/contacts/${task.contact_id}/show`);
	let textError = state(false);
	let dueError = state(false);
	let saving = state(false);
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const text = field(form, 'text');
		const due = fromLocalInput(field(form, 'due_date'));
		textError = !text.trim();
		dueError = !due;
		if (!text.trim() || !due) {
			notifyInvalid();
			return;
		}
		saving = true;
		try {
			await update('tasks', task.id, { text, due_date: toLocalInput(task.due_date) === field(form, 'due_date') ? task.due_date : due, type: field(form, 'type') || 'none' });
			form.dispatchEvent(new CustomEvent('editorclose', { bubbles: true }));
			await refresh();
		} finally {
			saving = false;
		}
	};

	<div data-base-ui-portal="" data-slot="drawer-portal">
		<div role="presentation" aria-hidden="true" class="fixed inset-0 z-50 bg-black/10" style="z-index: 51;" onClick={(event: MouseEvent) => close(event)}></div>
		<div data-open="" role="presentation" data-slot="drawer-viewport" data-modal="true" class={VIEWPORT} style="z-index: 51;">
			<div data-open="" data-swipe-direction="down" role="dialog" tabindex="-1" data-slot="drawer-popup" data-swipe-axis="y" data-focus-self="" class={DRAWER_POPUP} aria-labelledby="task-edit-heading" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close(event)}>
				<div data-drawer-content="" data-slot="drawer-content" class={CONTENT}>
					<form id="edit-task-form" class="min-h-0 flex-1 flex flex-col" onSubmit={save}>
						<div class="box-content h-14 shrink-0 flex items-center pl-4 pr-13 border-b">
							<h2 id="task-edit-heading" data-slot="drawer-title" class="font-medium text-foreground min-w-0 flex-1 truncate">
								<span><a href={taskContact}><span class="text-xl font-semibold truncate">{task.contact_name ? `Edit task for ${task.contact_name}` : 'Edit task'}</span></a></span>
							</h2>
						</div>
						<div class="flex-1 overflow-y-auto flex flex-col gap-3 p-4 pb-4!">
							<div class="flex flex-col gap-4">
								<div data-slot="form-item" class="grid gap-2 m-0" role="group">
									<label data-slot="form-label" class={formLabel()} data-error={textError ? 'true' : 'false'} for="task-edit-text"><span>Description<span aria-hidden="true">{'\u2009*'}</span></span></label>
									<textarea id="task-edit-text" data-slot="form-control" class={textarea()} name="text" aria-invalid={textError ? 'true' : 'false'}>{task.text}</textarea>
									@if (textError) {
										<p class="text-sm text-destructive">Required</p>
									}
								</div>
								<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
									<div data-slot="form-item" class="grid gap-2" role="group">
										<label data-slot="form-label" class={formLabel()} data-error={dueError ? 'true' : 'false'} for="task-edit-due"><span>Due date<span aria-hidden="true">{'\u2009*'}</span></span></label>
										<input id="task-edit-due" data-slot="form-control" aria-invalid={dueError ? 'true' : 'false'} class={input(DATE)} type="datetime-local" value={toLocalInput(task.due_date)} name="due_date" />
										@if (dueError) {
											<p class="text-sm text-destructive">Required</p>
										}
									</div>
									<SelectField id="task-edit-type" name="type" text="Type" required={true} options={taskTypes} initial={task.type ?? 'none'} />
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
					<button type="button" tabindex="0" data-slot="drawer-close" class={DRAWER_CLOSE} onClick={(event: MouseEvent) => close(event)}>
						<XIcon cls="size-5" />
						<span class="sr-only">Close</span>
					</button>
				</div>
			</div>
		</div>
	</div>
}

export function NoteEditDrawer({ noteId, contactId, text, title }: { noteId: number; contactId: number; text: string; title: string }) @{
	let contact = state(contactId);
	let error = state(false);
	let saving = state(false);
	let menuOpen = state(false);
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const value = field(form, 'text');
		error = !value.trim();
		if (!value.trim()) {
			notifyInvalid();
			return;
		}
		saving = true;
		try {
			await update('contact_notes', noteId, { text: value });
			form.dispatchEvent(new CustomEvent('editorclose', { bubbles: true }));
			await refresh();
		} finally {
			saving = false;
		}
	};
	const destroy = (event: MouseEvent) => {
		menuOpen = false;
		close(event);
		deleted('contact_notes', [noteId], { message: 'resources.notes.deleted' });
		void navigate(`/contacts/${contactId}/show`);
	};

	<div data-base-ui-portal="" data-slot="drawer-portal">
		<div role="presentation" aria-hidden="true" class="fixed inset-0 z-50 bg-black/10" style="z-index: 51;" onClick={(event: MouseEvent) => close(event)}></div>
		<div data-open="" role="presentation" data-slot="drawer-viewport" data-modal="true" class={VIEWPORT} style="z-index: 51;">
			<div data-open="" data-swipe-direction="down" role="dialog" tabindex="-1" data-slot="drawer-popup" data-swipe-axis="y" class={DRAWER_POPUP} aria-labelledby="note-edit-heading" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close(event)}>
				<div data-drawer-content="" data-slot="drawer-content" class={CONTENT}>
					<form id="note-edit-form" class="min-h-0 flex-1 flex flex-col" onSubmit={save}>
						<div class="box-content h-14 shrink-0 flex items-center pl-4 pr-13 border-b">
							<h2 id="note-edit-heading" data-slot="drawer-title" class="font-medium text-foreground min-w-0 flex-1 truncate">
								<span><a href={`/contacts/${contact}/show`}><span class="text-xl font-semibold truncate">{title}</span></a></span>
							</h2>
							<div class="shrink-0">
								<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" id="note-edit-menu" aria-haspopup="menu" aria-expanded={menuOpen ? 'true' : 'false'} class={button('ghost', 'icon', 'rounded-full')} onClick={() => {
									menuOpen = !menuOpen;
									if (menuOpen) placePopup('note-edit-menu', 'note-edit-menu-pos', 'bottom', 'end');
								}}>
									<EllipsisVerticalIcon cls="size-5" />
									<span class="sr-only">Open menu</span>
								</button>
							</div>
						</div>
						<div class="flex-1 overflow-y-auto flex flex-col gap-3 p-4 pb-4!">
							<div class="flex flex-col flex-1 -m-4">
								<div class="flex-1 flex flex-col">
									<textarea name="text" data-autofocus="true" placeholder="Add a note" class="flex-1 min-h-0 resize-none bg-background p-4 outline-none text-base">{text}</textarea>
									@if (error) {
										<p class="px-4 text-sm text-destructive">Required</p>
									}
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
					<button type="button" tabindex="0" data-slot="drawer-close" class={DRAWER_CLOSE} onClick={(event: MouseEvent) => close(event)}>
						<XIcon cls="size-5" />
						<span class="sr-only">Close</span>
					</button>
				</div>
			</div>
		</div>
		@if (menuOpen) {
			<div data-base-ui-portal="" style="position: fixed; top: 0px; left: 0px; z-index: 52;">
				<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 1;" onClick={() => (menuOpen = false)}></div>
				<div role="presentation" class="isolate z-50 outline-none" id="note-edit-menu-pos">
					<div data-open="" tabindex="-1" role="menu" aria-labelledby="note-edit-menu" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (menuOpen = false)}>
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
