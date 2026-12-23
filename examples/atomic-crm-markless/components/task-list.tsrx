// acrm/tasks/TasksListByDueDate.tsx, TaskListFilter.tsx, TasksIterator.tsx and Task.tsx: open tasks grouped by
// when they are due, `perPage` a group with "Load more"; each with its done checkbox and its actions menu (postpone to
// tomorrow or next week, edit, delete with undo). One menu serves every row, placed at the row's trigger.
import { computed, state } from '@markless/core';
import { InBrowser } from './in-browser.tsrx';
import { EllipsisVerticalIcon } from './icons/ellipsis-vertical.tsrx';
import { CheckIcon } from './icons/check.tsrx';
import { TaskEditor } from './task-editor.tsrx';
import { placePopup } from '../lib/behaviors.ts';
import type { Labeled } from '../lib/config.ts';
import { update, type Row } from '../lib/data.ts';
import { deleted } from '../lib/deleted.ts';
import { dateTime } from '../lib/dates.ts';
import { groupTasks, postponed } from '../lib/tasks.ts';
import { tasks } from '../server/pages.ts';
import { button, checkbox, checkboxIndicator, cn, menu } from '../lib/ui.ts';

const HIDDEN_INPUT = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
function anyTasks(groups: { tasks: Row[] }[]): boolean {
	return groups.some((g) => g.tasks.length > 0);
}
const byDate = (tasks: Row[]) => tasks.sort((a, b) => Date.parse(a.due_date) - Date.parse(b.due_date));
const ITEM = 'cursor-pointer h-12 md:h-8 px-4 md:px-2 text-base md:text-sm';

export interface Tasks {
	readonly phone: boolean;
	readonly taskTypes: Labeled[];
	readonly tasks: Row[];
}
interface Shown {
	readonly contactId: number | null;
	readonly perPage: number;
	readonly empty: string;
	readonly grouped?: boolean;
}

/** The tasks of a user or of a contact, loaded with the page they stand on. */
export function TaskList({ saleId, contactId, perPage, empty }: Shown & { readonly saleId: number | null }) @{
	const data = computed(async () => tasks(saleId, contactId));

	@try {
		<TaskRows data={data} contactId={contactId} perPage={perPage} empty={empty} />
	} @pending {
		<div class="flex flex-col gap-4"></div>
	}
}

export function TaskRows({ data, contactId, perPage, empty, grouped }: Shown & { readonly data: Tasks }) @{
	const byContact = contactId !== null;
	let menuFor = state<number | null>(null);
	/** Changed here and not in what was loaded yet, by task. */
	let changed = state<Record<number, Partial<Row>>>({});
	/** Deleted, their Undo still to be had. */
	let gone = state<number[]>([]);
	let limits = state<Record<string, number>>({});
	const groups = computed(() => groupTasks(byDate(data.tasks.filter((t) => !gone.includes(t.id)).map((t) => ({ ...t, ...changed[t.id] }))), byContact && !grouped, limits, perPage).map((g) => ({ ...g, visible: g.visible.slice(0, g.limit) })));
	const change = async (id: number, fields: Partial<Row>) => {
		changed = { ...changed, [id]: fields };
		try {
			await update('tasks', id, fields);
		} finally {
			const { [id]: _, ...rest } = changed;
			changed = rest;
		}
	};
	const toggle = (task: Row) => change(task.id, { done_date: task.done_date ? null : new Date().toISOString() });
	const postpone = async (days: number) => {
		const id = menuFor;
		menuFor = null;
		if (id !== null) await change(id, { due_date: postponed(days) });
	};
	const drop = (id: number) => {
		gone = [...gone, id];
		deleted('tasks', [id], { message: 'resources.tasks.deleted', undo: () => (gone = gone.filter((one) => one !== id)) });
	};
	const destroy = () => {
		const id = menuFor;
		menuFor = null;
		if (id !== null) drop(id);
	};
	const edit = () => {
		const id = menuFor;
		menuFor = null;
		document.querySelector<HTMLElement>('[data-task-editor]')?.dispatchEvent(new CustomEvent('taskedit', { detail: data.tasks.find((t) => t.id === id) }));
	};

	<div class={empty || anyTasks(groups) ? 'flex flex-col gap-4' : 'contents'} onTaskdelete={(event: Event) => drop((event as CustomEvent<number>).detail)}>
		@if (!anyTasks(groups) && empty) {
			<p class="text-sm">{empty}</p>
		}
		@if (anyTasks(groups)) {
			<div class="flex flex-col gap-4" data-task-groups="">
				@for (const group of groups; key group.key) {
					<div class="flex flex-col gap-2" data-task-group={group.key} hidden={!group.tasks.length}>
						<p class="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-2" hidden={!group.title}>{group.title}</p>
						<div class="space-y-4 md:space-y-2 " data-task-rows="">
							@for (const task of group.visible; key task.id) {
								<div class="flex items-start justify-between">
									<div class="flex items-start gap-2 flex-1">
										<span data-checked={task.done_date ? '' : undefined} data-unchecked={task.done_date ? undefined : ''} role="checkbox" tabindex="0" aria-checked={task.done_date ? 'true' : 'false'} data-slot="checkbox" class={checkbox('mt-1')} onClick={() => toggle(task)}>
											<span data-checked="" data-slot="checkbox-indicator" class={checkboxIndicator} hidden={!task.done_date}><CheckIcon /></span>
										</span>
										<input id={`checkbox-list-label-${task.id}`} tabindex="-1" aria-hidden="true" type="checkbox" checked={Boolean(task.done_date)} style={HIDDEN_INPUT} />
										<div class={`flex-grow ${task.done_date ? 'line-through' : ''}`}>
											<div class="text-sm">
												<span class="font-semibold text-sm" hidden={!task.type || task.type === 'none'}>{task.typeLabel}</span>
												{task.type && task.type !== 'none' ? ' ' : ''}
												{task.text}
											</div>
											<div class="text-sm text-muted-foreground">
												<span>due</span>{' '}
												<span data-due="">{dateTime(task.due_date)}</span>
												<span class="inline text-sm text-muted-foreground" hidden={byContact}>
													<a href={`/contacts/${task.contact_id}/show`}>{' '}<span>{`(Re: ${task.contact_name})`}</span></a>
												</span>
											</div>
										</div>
									</div>
									<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-label="task actions" aria-haspopup="menu" aria-expanded={menuFor === task.id ? 'true' : 'false'} id={`task-actions-${task.id}`} class={button('ghost', 'icon', 'h-5 pr-0! size-8 cursor-pointer')} onClick={() => {
										menuFor = menuFor === task.id ? null : task.id;
										if (menuFor !== null) placePopup(`task-actions-${task.id}`, 'task-actions-pos', 'bottom', 'end');
									}}>
										<EllipsisVerticalIcon cls="size-5 md:size-4" />
									</button>
								</div>
							}
						</div>
						<div class="flex justify-center" data-more="" hidden={!group.more}>
							<a href="#" class="text-sm underline hover:no-underline" onClick={(event: MouseEvent) => {
								event.preventDefault();
								limits = { ...limits, [group.key]: group.limit + 10 };
							}}>Load more</a>
						</div>
					</div>
				}
			</div>
		}
		@if (menuFor !== null) {
			<div data-base-ui-portal="">
				<InBrowser />
				<div role="presentation" data-base-ui-inert="" style="position: fixed; inset: 0px; user-select: none;" onClick={() => (menuFor = null)}></div>
				<div data-open="" data-side="bottom" data-align="end" role="presentation" class="isolate z-50 outline-none" id="task-actions-pos">
					<div data-side="bottom" data-align="end" data-open="" tabindex="-1" role="menu" aria-labelledby={`task-actions-${menuFor}`} data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (menuFor = null)}>
						<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item(ITEM)} onClick={() => postpone(1)}>Postpone to tomorrow</div>
						<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item(ITEM)} onClick={() => postpone(7)}>Postpone to next week</div>
						<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item(ITEM)} onClick={edit}>Edit</div>
						<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={menu.item(ITEM)} onClick={destroy}>Delete</div>
					</div>
				</div>
			</div>
		}
		<TaskEditor taskTypes={data.taskTypes} phone={data.phone} />
	</div>

}

export { cn };
