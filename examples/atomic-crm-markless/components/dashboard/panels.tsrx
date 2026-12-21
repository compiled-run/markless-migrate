// The dashboard's middle and right columns: acrm/dashboard/DealsChart.tsx, DashboardActivityLog.tsx, TasksList.tsx.
import { computed } from '@markless/core';
import { ActivityLog } from '../activity-log.tsrx';
import { ClockIcon, PlusIcon, SquareCheckBigIcon, TrendingUpIcon } from '../icons.tsrx';
import { AddTask } from '../add-task.tsrx';
import { TasksByDueDate } from '../tasks-by-due-date.tsrx';
import { dealsChartData, drawDealsChart } from '../../lib/chart.ts';
import { getList } from '../../lib/data.ts';
import type { Labeled } from '../../lib/config.ts';
import { button, card } from '../../lib/ui.ts';

const sixMonthsAgo = () => new Date(new Date().setMonth(new Date().getMonth() - 6)).toISOString();

export function DealsChart() @{
	const months = computed(async () => dealsChartData((await getList('deals', { pagination: { page: 1, perPage: 100 }, sort: { field: 'created_at', order: 'ASC' }, filter: { 'created_at@gte': sixMonthsAgo() } })).data as never));

	<div class="flex flex-col">
		<div class="flex items-center mb-4">
			<div class="mr-3 flex">
				<TrendingUpIcon cls="text-muted-foreground w-6 h-6" />
			</div>
			<h2 class="text-xl font-semibold text-muted-foreground">Upcoming Deal Revenue</h2>
		</div>
		@try {
			<div class="h-[400px]" attach={drawDealsChart(months, 'Won', 'Lost')}></div>
		} @pending {
			<div class="h-[400px]"></div>
		}
	</div>
}

export function LatestActivity({ meId, mobile }: { meId: number; mobile?: boolean }) @{
	<div class="flex flex-col">
		<div class="flex items-center mb-4 md:mb-2">
			<div class="mr-3 flex">
				<ClockIcon cls="text-muted-foreground w-6 h-6" />
			</div>
			<h2 class="text-xl font-semibold text-muted-foreground">Latest Activity</h2>
		</div>
		@if (mobile) {
			<ActivityLog meId={meId} pageSize={10} mobile={true} />
		} @else {
			<div data-slot="card" data-size="default" class={card('mb-2 p-6')}>
				<ActivityLog meId={meId} pageSize={10} />
			</div>
		}
	</div>
}

export function UpcomingTasks({ meId, taskTypes }: { meId: number; taskTypes: Labeled[] }) @{
	<div class="flex flex-col gap-2">
		<div class="flex items-center">
			<div class="mr-3 flex">
				<SquareCheckBigIcon cls="text-muted-foreground w-6 h-6" />
			</div>
			<h2 class="text-xl font-semibold text-muted-foreground flex-1">Upcoming Tasks</h2>
			<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Create task" id="base-ui-_r_j_" data-base-ui-tooltip-trigger="" class={button('ghost', 'sm', 'p-2 cursor-pointer')} onClick={() => document.querySelector<HTMLElement>('[data-task-creator]')?.dispatchEvent(new CustomEvent('opentask', { detail: {} }))}>
				<PlusIcon cls="w-4 h-4" />
			</button>
		</div>
		<div data-slot="card" data-size="default" class={card('p-4 mb-2')}>
			<div class="flex flex-col gap-4">
				<TasksByDueDate saleId={meId} contactId={null} perPage={5} empty="Tasks added to your contacts will appear here." />
			</div>
		</div>
		<AddTask meId={meId} taskTypes={taskTypes} pickContact={true} />
	</div>
}
