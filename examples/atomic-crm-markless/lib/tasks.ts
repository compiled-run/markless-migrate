// acrm/tasks/tasksPredicate.ts and TasksListByDueDate.tsx: open tasks (and those done in the last five minutes)
// grouped by when they are due, in the local time zone, weeks starting on Sunday.
import type { Row } from './data.ts';

const startOfToday = () => {
	const d = new Date();
	return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
const endOfToday = () => new Date(startOfToday().getTime() + 864e5 - 1);
const endOfTomorrow = () => {
	const s = startOfToday();
	return new Date(s.getFullYear(), s.getMonth(), s.getDate() + 2) .getTime() - 1;
};
const endOfWeek = () => {
	const s = startOfToday();
	return new Date(s.getFullYear(), s.getMonth(), s.getDate() + (6 - s.getDay()) + 1).getTime() - 1;
};

export const isDone = (t: Row) => t.done_date != null;
export const isRecentlyDone = (t: Row) => t.done_date != null && new Date(t.done_date).getTime() > Date.now() - 5 * 60 * 1000;
export const isBeforeFriday = () => new Date().getDay() < 5;

export interface TaskGroup {
	readonly key: 'overdue' | 'today' | 'tomorrow' | 'this_week' | 'later';
	readonly title: string;
	readonly tasks: Row[];
	/** The first `limit` of them: what the group shows before "Load more". */
	readonly visible: Row[];
	readonly more: boolean;
}

const TITLES = { overdue: 'Overdue', today: 'Today', tomorrow: 'Tomorrow', this_week: 'This week', later: 'Later' } as const;

export function groupTasks(tasks: readonly Row[], byContact: boolean, limits: Record<string, number> = {}, perPage = 5): TaskGroup[] {
	const ongoing = tasks.filter((t) => !isDone(t) || isRecentlyDone(t));
	const due = (t: Row) => new Date(t.due_date).getTime();
	const today0 = startOfToday().getTime();
	const today1 = endOfToday().getTime();
	const tomorrow1 = endOfTomorrow();
	const week1 = endOfWeek();
	const groups: Omit<TaskGroup, 'visible' | 'more'>[] = byContact ? [{ key: 'later', title: '', tasks: ongoing }] : [
		{ key: 'overdue', title: TITLES.overdue, tasks: ongoing.filter((t) => due(t) < today0) },
		{ key: 'today', title: TITLES.today, tasks: ongoing.filter((t) => due(t) >= today0 && due(t) < today1) },
		{ key: 'tomorrow', title: TITLES.tomorrow, tasks: ongoing.filter((t) => due(t) >= today1 && due(t) < tomorrow1) },
		{ key: 'this_week', title: TITLES.this_week, tasks: ongoing.filter((t) => due(t) >= tomorrow1 && due(t) < week1) },
		{ key: 'later', title: TITLES.later, tasks: ongoing.filter((t) => due(t) >= week1) },
	];
	return groups.map((g) => {
		const limit = limits[g.key] ?? perPage;
		return { ...g, visible: g.tasks.slice(0, limit), more: g.tasks.length > limit };
	});
}

/** acrm's getPostponedDueDate. */
export const postponed = (days: number) => new Date(Date.now() + days * 864e5).toISOString();
