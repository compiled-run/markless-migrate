// The rows of a task list (components/tasks-by-due-date.tsrx) as a change leaves them, before the server draws them so: the original
// changes the task in its cache and groups again. A row not in the page yet comes with the server's page.
import { dateTime } from './dates.ts';
import type { TaskGroup } from './tasks.ts';

const rowOf = (id: number) => document.getElementById(`checkbox-list-label-${id}`)?.parentElement?.parentElement ?? null;

/** Whether the task is ticked: the row says it, whose task is the one the page came with. */
export const ticked = (id: number): boolean => rowOf(id)?.querySelector('[role="checkbox"]')?.getAttribute('aria-checked') === 'true';

export function showDone(id: number, done: boolean): void {
	const row = rowOf(id);
	const box = row?.querySelector('[role="checkbox"]');
	if (!row || !box) return;
	box.setAttribute('aria-checked', String(done));
	box.toggleAttribute('data-checked', done);
	box.toggleAttribute('data-unchecked', !done);
	box.querySelector('[data-slot="checkbox-indicator"]')?.toggleAttribute('hidden', !done);
	row.querySelector('.flex-grow')?.classList.toggle('line-through', done);
}

/** `id`'s new date and every group's rows, in their order. */
export function showGroups(id: number, due: string, groups: readonly TaskGroup[]): void {
	const moved = rowOf(id);
	const list = moved?.closest('[data-task-groups]');
	if (!moved || !list) return;
	moved.querySelector('[data-due]')!.textContent = dateTime(due);
	for (const group of groups) {
		const box = list.querySelector<HTMLElement>(`[data-task-group="${group.key}"]`);
		const rows = box?.querySelector('[data-task-rows]');
		if (!box || !rows) continue;
		box.hidden = !group.tasks.length;
		box.querySelector<HTMLElement>('[data-more]')!.hidden = !group.more;
		let at = rows.firstElementChild;
		group.visible.forEach((task, i) => {
			const row = rowOf(task.id);
			if (!row) return;
			row.hidden = i >= group.limit;
			if (row === at) at = at.nextElementSibling;
			else rows.insertBefore(row, at);
		});
		for (; at; at = at.nextElementSibling) (at as HTMLElement).hidden = true;
	}
}
