// acrm/tasks/TasksListByDueDate.tsx, TaskListFilter.tsx, TasksIterator.tsx and Task.tsx: open tasks grouped by
// when they are due, `perPage` a group with "Load more"; each with its done checkbox and its actions menu (postpone to
// tomorrow or next week, edit, delete with undo). One menu serves every row, placed at the row's trigger.
import { computed, state } from '@markless/core';
import { InBrowser } from './in-browser.tsrx';
import { EllipsisVerticalIcon } from './icons/ellipsis-vertical.tsrx';
import { CheckIcon } from './icons/check.tsrx';
import { TaskEditor } from './task-editor.tsrx';
import { placePopup } from '../lib/behaviors.ts';
import { getList, getMany, isMobile, kept, update, type Row } from '../lib/data.ts';
import { deleted } from '../lib/deleted.ts';
import { keep } from '../lib/page-memory.ts';
import { dateTime } from '../lib/dates.ts';
import { detached, refresh } from '../lib/refresh.ts';
import { showDone, showGroups, ticked } from '../lib/task-rows.ts';
import { groupTasks, postponed } from '../lib/tasks.ts';
import { configuration } from '../lib/configuration.ts';
import { button, checkbox, checkboxIndicator, cn, menu } from '../lib/ui.ts';

const HIDDEN_INPUT = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
function anyTasks(groups: { tasks: Row[] }[]): boolean {
	return groups.some((g) => g.tasks.length > 0);
}
const ITEM = 'cursor-pointer h-12 md:h-8 px-4 md:px-2 text-base md:text-sm';

async function loadTasks(saleId: number | null, contactId: number | null): Promise<Row[]> {
	const tasks = (await getList('tasks', { pagination: { page: 1, perPage: 1000 }, sort: { field: 'due_date', order: 'ASC' }, filter: contactId !== null ? { contact_id: contactId } : { sales_id: saleId } })).data;
	const contacts = await getMany('contacts', [...new Set(tasks.map((t) => t.contact_id))]);
	const names = new Map(contacts.map((c) => [c.id, `${c.first_name} ${c.last_name}`]));
	return tasks.map((t) => ({ ...t, contact_name: names.get(t.contact_id) ?? '' }));
}

/** How many each group shows, once "Load more" was used. */
const shownKey = (contactId: number | null) => `tasks.${contactId ?? 'mine'}`;
async function shownBy(contactId: number | null): Promise<Record<string, number>> {
	const found = await kept(shownKey(contactId));
	return found && typeof found === 'object' ? (found as Record<string, number>) : {};
}

export function TasksByDueDate({ saleId, contactId, perPage, empty, grouped }: { saleId: number | null; contactId: number | null; perPage: number; empty: string; grouped?: boolean }) @{
	const byContact = contactId !== null;
	// State, not the props: the `@if`s below are of data read for them (LOG M1).
	let sale = state(saleId);
	let contact = state(contactId);
	let menuFor = state<number | null>(null);
	let pending = state<number[]>([]);
	const data = computed(async () => {
		const [loaded, cfg, phone, shown] = await Promise.all([loadTasks(sale, contact), configuration(), isMobile(), shownBy(contact)]);
		const tasks = loaded.map((t) => ({ ...t, typeLabel: cfg.taskTypes.find((x) => x.value === t.type)?.label ?? t.type }));
		return { tasks, phone, taskTypes: cfg.taskTypes, shown, groups: groupTasks(tasks, byContact && !grouped, shown, perPage) };
	});
	const more = async (key: string) => {
		keep(shownKey(contact), { ...data.shown, [key]: (data.shown[key] ?? perPage) + 10 });
		await refresh();
	};
	/** The dates of tasks postponed since the page came. */
	let moved = state<Record<number, string>>({});
	/** Nothing is read again, as in the original: the task stays where it is, with its line, until the list is next drawn. */
	const toggle = (task: Row) => {
		if (pending.includes(task.id)) return;
		pending = [...pending, task.id];
		detached(async () => {
			const done = !ticked(task.id);
			try {
				await update('tasks', task.id, { done_date: done ? new Date().toISOString() : null });
				showDone(task.id, done);
			} finally {
				pending = pending.filter((id) => id !== task.id);
			}
		});
	};
	const postpone = (days: number) => {
		const id = menuFor;
		menuFor = null;
		if (id === null) return;
		detached(async () => {
			const due_date = postponed(days);
			await update('tasks', id, { due_date });
			moved = { ...moved, [id]: due_date };
			const now = (data.tasks as Row[]).map((t): Row => ({ ...t, due_date: moved[t.id] ?? t.due_date, done_date: ticked(t.id) ? (t.done_date ?? new Date().toISOString()) : t.done_date })).sort((a, b) => Date.parse(a.due_date) - Date.parse(b.due_date));
			showGroups(id, due_date, groupTasks(now, byContact && !grouped, data.shown, perPage));
			// The same again from the server, and the rows that were not in the page.
			await refresh();
		});
	};
	const drop = (id: number) => {
		deleted('tasks', [id], { message: 'resources.tasks.deleted' });
		void refresh();
	};
	const destroy = () => {
		const id = menuFor;
		menuFor = null;
		if (id !== null) drop(id);
	};
	const edit = () => {
		const id = menuFor;
		menuFor = null;
		document.querySelector<HTMLElement>('[data-task-editor]')?.dispatchEvent(new CustomEvent('taskedit', { detail: { ...(data.tasks as Row[]).find((t) => t.id === id), ...(id !== null && moved[id] ? { due_date: moved[id] } : {}) } }));
	};

	@try {
		<div class={empty || anyTasks(data.groups) ? 'flex flex-col gap-4' : 'contents'} onTaskdelete={(event: Event) => drop((event as CustomEvent<number>).detail)}>
			@if (!anyTasks(data.groups) && empty) {
				<p class="text-sm">{empty}</p>
			}
			@if (anyTasks(data.groups)) {
				<div class="flex flex-col gap-4" data-task-groups="">
					@for (const group of data.groups; key group.key) {
						<div class="flex flex-col gap-2" data-task-group={group.key} hidden={!group.tasks.length}>
							<p class="text-xs uppercase tracking-wider text-muted-foreground font-medium mb-2" hidden={!group.title}>{group.title}</p>
							<div class="space-y-4 md:space-y-2 " data-task-rows="">
								@for (const task of group.visible; key task.id) {
									<div class="flex items-start justify-between" hidden={group.visible.indexOf(task) >= group.limit}>
										<div class="flex items-start gap-2 flex-1">
											<span data-checked={task.done_date ? '' : undefined} data-unchecked={task.done_date ? undefined : ''} data-disabled={pending.includes(task.id) ? '' : undefined} role="checkbox" tabindex="0" aria-checked={task.done_date ? 'true' : 'false'} data-slot="checkbox" class={checkbox('mt-1')} onClick={() => toggle(task)}>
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
									void more(group.key);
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
	} @pending {
		<div class="flex flex-col gap-4"></div>
	}
}

export { cn };
