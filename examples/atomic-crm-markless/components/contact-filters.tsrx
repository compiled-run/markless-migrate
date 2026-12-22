// acrm/contacts/ContactListFilter.tsx in misc/ResponsiveFilters.tsx: the contacts list's filters (last seen, status,
// tags, pending tasks, account manager), each a toggle (misc/ToggleFilterButton.tsx). On desktop a sidebar with the
// name search first; on mobile the body of the "Add filter" sheet. A toggle navigates: the server renders the list
// for the new address (lib/list-params.ts).
import { ClockIcon, SearchIcon, SquareCheckBigIcon, TagIcon, TrendingUpIcon, UsersIcon } from './icons.tsrx';
import { CONTACT_DEFAULTS, type FilterButton } from '../lib/contacts.ts';
import { goTo, readParams, toggled } from '../lib/list-params.ts';
import { badge, button, cn, input } from '../lib/ui.ts';

const TOGGLE = 'cursor-pointer flex flex-row items-center justify-between gap-2 px-2.5 w-full w-auto md:w-full justify-between h-10 md:h-8';
const toggleClass = (active: boolean, extra = '') => button(active ? 'secondary' : 'ghost', 'sm', cn(TOGGLE, extra));
const DESKTOP = 'w-52 min-w-52 order-first pt-0.75 flex flex-col gap-4';
const MOBILE = 'flex-1 overflow-y-auto flex flex-col gap-3 pb-4';

export function ContactFilters({ mobile, q, lastSeen, statuses, tags, withTasks, managers, admin }: { mobile: boolean; q: string; lastSeen: FilterButton[]; statuses: FilterButton[]; tags: FilterButton[]; withTasks: boolean; managers: FilterButton[]; admin: boolean }) @{
	const setFilter = (value: Record<string, unknown>) => {
		const p = readParams(location.search, CONTACT_DEFAULTS);
		void goTo('/contacts', { ...p, filter: toggled(value, p.filter), page: 1 });
	};
	const search = (event: Event) => {
		const value = (event.target as HTMLInputElement).value;
		const p = readParams(location.search, CONTACT_DEFAULTS);
		const filter = { ...p.filter };
		if (value) filter.q = value;
		else delete filter.q;
		void goTo('/contacts', { ...p, filter, page: 1 });
	};

	<div class={mobile ? MOBILE : DESKTOP}>
		@if (!mobile) {
			<form onSubmit={(event: SubmitEvent) => event.preventDefault()}>
				<div class="flex flex-grow relative mt-auto">
					<div data-slot="form-item" class="grid gap-2 flex-grow" role="group">
						<input id="contacts-q" data-slot="form-control" placeholder="Search name, company..." aria-describedby="contacts-q-description" aria-invalid="false" class={input()} value={q} name="q" onChange={search} />
					</div>
					<SearchIcon cls="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4" />
				</div>
			</form>
		}
		<div class="flex flex-col gap-2">
			<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><ClockIcon />Last seen</h3>
			<div class="flex md:flex-col flex-wrap items-start pl-4">
				@for (const f of lastSeen; key f.key) {
					<button type="button" tabindex="0" data-slot="button" class={toggleClass(f.active)} onClick={() => setFilter(f.value)}>
						{f.label}
						@if (f.active) {
							<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
						}
					</button>
				}
			</div>
		</div>
		<div class="flex flex-col gap-2">
			<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><TrendingUpIcon />Status</h3>
			<div class="flex md:flex-col flex-wrap items-start pl-4">
				@for (const f of statuses; key f.key) {
					<button type="button" tabindex="0" data-slot="button" class={toggleClass(f.active)} onClick={() => setFilter(f.value)}>
						<span>
							{f.label}{' '}
							<div class="group relative inline-block mr-2">
								<span class="inline-block w-2.5 h-2.5 rounded-full" style={`background-color: ${f.color};`}></span>
								<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{f.label}</div>
							</div>
						</span>
						@if (f.active) {
							<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
						}
					</button>
				}
			</div>
		</div>
		<div class="flex flex-col gap-2">
			<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><TagIcon />Tags</h3>
			<div class="flex md:flex-col flex-wrap items-start pl-4">
				@for (const f of tags; key f.key) {
					<button type="button" tabindex="0" data-slot="button" class={toggleClass(f.active)} onClick={() => setFilter(f.value)}>
						<span data-slot="badge" data-variant="secondary" class={badge('secondary', 'text-black text-sm md:text-xs font-normal cursor-pointer')} style={f.tagStyle}>{f.label}</span>
						@if (f.active) {
							<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
						}
					</button>
				}
			</div>
		</div>
		<div class="flex flex-col gap-2">
			<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><SquareCheckBigIcon />Tasks</h3>
			<div class="flex md:flex-col flex-wrap items-start pl-4">
				<button type="button" tabindex="0" data-slot="button" class={button(withTasks ? 'secondary' : 'ghost', 'sm', 'cursor-pointer flex flex-row items-center justify-between gap-2 px-2.5 w-full h-10 md:h-8')} onClick={() => setFilter({ 'nb_tasks@gt': 0 })}>
					With pending tasks
					@if (withTasks) {
						<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
					}
				</button>
			</div>
		</div>
		<div class="flex flex-col gap-2">
			<h3 class="flex flex-row items-center gap-2 font-bold text-sm"><UsersIcon />Account manager</h3>
			<div class="flex md:flex-col flex-wrap items-start pl-4">
				@for (const f of managers.filter((f) => f.key === 'me' || admin); key f.key) {
					<button type="button" tabindex="0" data-slot="button" class={toggleClass(f.active, 'max-w-full')} onClick={() => setFilter(f.value)}>
						<span class="min-w-0 truncate">{f.label}</span>
						@if (f.active) {
							<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-circle-x opacity-50" aria-hidden="true"><circle cx="12" cy="12" r="10" /><path d="m15 9-6 6" /><path d="m9 9 6 6" /></svg>
						}
					</button>
				}
			</div>
		</div>
	</div>
}
