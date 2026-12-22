// acrm/tasks/TaskEdit.tsx: the "Edit task" dialog, opened by a `taskedit` event on its element (detail: the task, from
// its menu): description, due date, type, Delete and Save. Saving says "Task updated" with Undo; Delete goes to the
// list as `taskdelete` (components/tasks-by-due-date.tsrx).
import { state } from '@markless/core';
import { closestHome } from '../lib/popups.ts';
import { SaveIcon } from './icons/save.tsrx';
import { TrashIcon } from './icons/trash.tsrx';
import { XIcon } from './icons/x.tsrx';
import { SelectField } from './select-field.tsrx';
import { TaskEditDrawer } from './mobile/edit-drawer.tsrx';
import { focusSoon } from '../lib/popups.ts';
import type { Labeled } from '../lib/config.ts';
import { update, type Row } from '../lib/data.ts';
import { field, fromLocalInput, toLocalInput } from '../lib/forms.ts';
import { t } from '../lib/i18n.ts';
import { notify, notifyInvalid } from '../lib/notify.ts';
import { refresh } from '../lib/refresh.ts';
import { undoEdit } from '../lib/undo-edit.ts';
import { button, dialog, formLabel, input, textarea } from '../lib/ui.ts';

const DATE = 'ra-input ra-input-due_date scheme-light dark:scheme-dark relative [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:opacity-100 appearance-none';
const DELETE = 'h-9 cursor-pointer hover:bg-destructive/10! text-destructive! border-destructive! focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40';

/** The dialog itself, mounted while open (the original mounts it only then). */
function TaskEditorDialog({ task, taskTypes }: { task: Row; taskTypes: Labeled[] }) @{
	let textError = state(false);
	let dueError = state(false);
	let saving = state(false);
	const close = () => document.querySelectorAll('[data-task-editor]').forEach((el) => el.dispatchEvent(new CustomEvent('editorclose')));
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const before = task;
		const text = field(form, 'text');
		const due = fromLocalInput(field(form, 'due_date'));
		textError = !text.trim();
		dueError = !due;
		if (!text.trim() || !due) {
			notifyInvalid();
			return;
		}
		// The field holds minutes: a date not touched keeps its seconds.
		const data = { text, due_date: toLocalInput(before.due_date) === field(form, 'due_date') ? before.due_date : due, type: field(form, 'type') || 'none' };
		saving = true;
		try {
			await update('tasks', before.id, data);
			close();
			notify('resources.tasks.updated', { undoable: true, undo: undoEdit('tasks', before, data) });
			await refresh();
		} finally {
			saving = false;
		}
	};
	const destroy = (event: MouseEvent) => {
		closestHome(event.target as HTMLElement, '[data-task-editor]')?.dispatchEvent(new CustomEvent('taskdelete', { bubbles: true, detail: task.id }));
		close();
	};

		<div data-base-ui-portal="" data-slot="dialog-portal">
			<div role="presentation" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
			<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={close}></div>
			<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content('lg:max-w-xl overflow-y-auto max-h-9/10 top-1/20 translate-y-0')} aria-labelledby="edit-task-title" style="--nested-dialogs: 0;" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
				<form class="flex flex-col gap-4" id="edit-task-form" onSubmit={save}>
					<div data-slot="dialog-header" class={dialog.header}>
						<h2 id="edit-task-title" data-slot="dialog-title" class={dialog.title}>{t('resources.tasks.action.edit')}</h2>
					</div>
					<div class="flex flex-col gap-4">
						<div data-slot="form-item" class="grid gap-2 m-0" role="group">
							<label data-slot="form-label" class={formLabel()} data-error={textError ? 'true' : 'false'} for="edit-task-text"><span>Description<span aria-hidden="true">{'\u2009*'}</span></span></label>
							<textarea id="edit-task-text" data-slot="form-control" class={textarea()} name="text" aria-invalid={textError ? 'true' : 'false'}>{task.text}</textarea>
							@if (textError) {
								<p class="text-sm text-destructive">Required</p>
							}
						</div>
						<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
							<div data-slot="form-item" class="grid gap-2" role="group">
								<label data-slot="form-label" class={formLabel()} data-error={dueError ? 'true' : 'false'} for="edit-task-due"><span>Due date<span aria-hidden="true">{'\u2009*'}</span></span></label>
								<input id="edit-task-due" data-slot="form-control" aria-invalid={dueError ? 'true' : 'false'} class={input(DATE)} type="datetime-local" value={toLocalInput(task.due_date)} name="due_date" />
								@if (dueError) {
									<p class="text-sm text-destructive">Required</p>
								}
							</div>
							<SelectField id="edit-task-type" name="type" text="Type" required={true} options={taskTypes} initial={task.type ?? 'none'} />
						</div>
					</div>
					<div data-slot="dialog-footer" class="flex flex-col-reverse gap-2 sm:flex-row w-full sm:justify-between gap-4">
						<button type="button" tabindex="0" data-slot="button" class={button('outline', 'default', DELETE)} onClick={destroy}>
							<TrashIcon />
							Delete
						</button>
						<button type="submit" tabindex="0" data-slot="button" disabled={saving} data-disabled={saving ? '' : undefined} class={button('default', 'default', 'cursor-pointer')}>
							<SaveIcon cls="h-4 w-4" />
							Save
						</button>
					</div>
				</form>
				<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={close}>
					<XIcon />
					<span class="sr-only">Close</span>
				</button>
			</div>
		</div>
}

export function TaskEditor({ taskTypes, phone }: { taskTypes: Labeled[]; phone: boolean }) @{
	let task = state<Row | null>(null);
	let drawer = state<Row | null>(null);
	const show = (event: Event) => {
		const found = (event as CustomEvent<Row | undefined>).detail ?? null;
		if (phone) drawer = found;
		else task = found;
		focusSoon('[data-slot="dialog-content"]');
	};

	<div data-task-editor="" style="display: contents;" onTaskedit={show} onEditorclose={() => {
		task = null;
		drawer = null;
	}}>
		@if (task) {
			<TaskEditorDialog task={task} taskTypes={taskTypes} />
		}
		@if (drawer) {
			<TaskEditDrawer task={drawer} taskTypes={taskTypes} />
		}
	</div>
}
