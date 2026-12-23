// acrm/contacts/ContactShow.tsx, ContactShowContentMobile: the header (back to the list, "Contact <name>", Edit), the
// contact's name, position and company, then three tabs: Notes (NotesIteratorMobile.tsx, each opening the note's
// page), "<n> tasks" (ContactTasksList.tsx) and Details. `?tab=tasks` opens a tab directly, as the original.
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { Avatar } from '../avatar.tsrx';
import { InfinitePagination } from '../infinite-pagination.tsrx';
import { ChevronLeftIcon } from '../icons/chevron-left.tsrx';
import { PencilIcon } from '../icons/pencil.tsrx';
import { TaskRows, type Tasks } from '../task-list.tsrx';
import { ContactBackgroundInfo, ContactPersonalInfo, ContactStatusSelect, ContactTags, type ContactView } from '../contacts/contact-details.tsrx';
import { ContactEditSheet } from './contact-edit-sheet.tsrx';
import { MobileHeader } from './header.tsrx';
import { trackContact } from '../../lib/recent-contacts.ts';
import { button, separator } from '../../lib/ui.ts';
import { listAddress } from '../../lib/list-memory.ts';

const TAB = "relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium whitespace-nowrap text-foreground/60 transition-all group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-disabled:pointer-events-none aria-disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground group-data-[variant=default]/tabs-list:data-active:shadow-sm group-data-[variant=line]/tabs-list:data-active:shadow-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent data-active:bg-background data-active:text-foreground dark:data-active:border-input dark:data-active:bg-input/30 dark:data-active:text-foreground after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:bottom-[-5px] group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-right-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100";
const TABS_LIST = 'group/tabs-list items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-horizontal/tabs:h-9 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col data-[variant=line]:rounded-none bg-muted grid w-full grid-cols-3 h-10';
const TABS = ['notes', 'tasks', 'details'];

export interface MobileNote {
	readonly id: number;
	readonly who: string;
	readonly hasStatus: boolean;
	readonly statusLabel: string;
	readonly statusColor: string;
	readonly date: string;
	readonly text: string;
}

export function MobileContactShow({ contactId, meId, search, name, first, last, avatarSrc, position, hasCompany, companyId, companyName, companyLogo, companyInitial, taskCount, notes, view, sales, tasks }: { tasks: Tasks; contactId: number; meId: number; search: string; name: string; first: string; last: string; avatarSrc: string | null; position: string; hasCompany: boolean; companyId: number; companyName: string; companyLogo: string | null; companyInitial: string; taskCount: string; notes: MobileNote[]; view: ContactView; sales: { value: string; label: string }[] }) @{
	const requested = new URLSearchParams(search).get('tab') ?? '';
	let tab = state(TABS.includes(requested) ? requested : 'notes');
	const choose = (value: string) => {
		if (value === tab) return;
		tab = value;
		const url = new URL(location.href);
		url.searchParams.set('tab', value);
		history.replaceState(history.state, '', url);
	};

	<span style="display: contents;">
		<MobileHeader>
			<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'icon', 'rounded-full size-5 pr-2')} onClick={() => void navigate(listAddress('/contacts'))}>
				<ChevronLeftIcon cls="size-6" />
				<span class="sr-only">Back to list</span>
			</button>
			<div class="flex flex-1 min-w-0">
				<a class="flex-1 min-w-0" href="/contacts">
					<h1 class="truncate text-xl font-semibold">{`Contact ${name}`}</h1>
				</a>
			</div>
			<button type="button" tabindex="0" data-slot="button" aria-label="Edit" class={button('ghost', 'icon', 'rounded-full')} onClick={() => document.querySelector('[data-contact-edit]')?.dispatchEvent(new CustomEvent('opencontactedit'))}>
				<PencilIcon cls="size-5" />
			</button>
		</MobileHeader>
		<main data-contact-viewed={String(contactId)} attach={trackContact} class="max-w-screen-xl mx-auto pt-18 px-4 pb-24 min-h-screen overflow-y-auto" id="main-content">
			<div class="mb-6">
				<div class="flex items-center mb-4">
					<Avatar src={avatarSrc} first={first} second={last} cls="w-10 h-10" fallbackCls="text-sm" />
					<div class="mx-3 flex-1">
						<h2 class="text-2xl font-bold">{name}</h2>
						<div class="text-sm text-muted-foreground">
							{position}
							@if (hasCompany) {
								<span>
									<a href={`/companies/${companyId}/show`}>
										<span class="underline">{companyName}</span>
									</a>
								</span>
							}
						</div>
					</div>
					<div hidden={!hasCompany}>
						<span class="no-underline">
							<a href={`/companies/${companyId}/show`}>
								<Avatar src={companyLogo} logoOf={companyName} first={companyInitial} cls="w-10 h-10" fallbackCls="text-sm" />
							</a>
						</span>
					</div>
				</div>
			</div>
			<div data-orientation="horizontal" data-slot="tabs" class="group/tabs flex gap-2 data-horizontal:flex-col w-full">
				<div data-orientation="horizontal" role="tablist" data-slot="tabs-list" data-variant="default" class={TABS_LIST}>
					<button type="button" data-orientation="horizontal" role="tab" aria-disabled="false" data-activation-direction="none" id="contact-tab-notes" aria-controls={tab === 'notes' ? 'contact-tab-panel' : undefined} aria-selected={tab === 'notes' ? 'true' : 'false'} data-active={tab === 'notes' ? '' : undefined} tabindex={tab === 'notes' ? '0' : '-1'} data-slot="tabs-trigger" class={TAB} onClick={() => choose('notes')}>Notes</button>
					<button type="button" data-orientation="horizontal" role="tab" aria-disabled="false" data-activation-direction="none" id="contact-tab-tasks" aria-controls={tab === 'tasks' ? 'contact-tab-panel' : undefined} aria-selected={tab === 'tasks' ? 'true' : 'false'} data-active={tab === 'tasks' ? '' : undefined} tabindex={tab === 'tasks' ? '0' : '-1'} data-slot="tabs-trigger" class={TAB} onClick={() => choose('tasks')}>{taskCount}</button>
					<button type="button" data-orientation="horizontal" role="tab" aria-disabled="false" data-activation-direction="none" id="contact-tab-details" aria-controls={tab === 'details' ? 'contact-tab-panel' : undefined} aria-selected={tab === 'details' ? 'true' : 'false'} data-active={tab === 'details' ? '' : undefined} tabindex={tab === 'details' ? '0' : '-1'} data-slot="tabs-trigger" class={TAB} onClick={() => choose('details')}>Details</button>
				</div>
				@if (tab === 'notes') {
					<div data-orientation="horizontal" role="tabpanel" id="contact-tab-panel" aria-labelledby="contact-tab-notes" tabindex="0" data-slot="tabs-content" class="flex-1 text-sm outline-none mt-2">
						@if (!notes.length) {
							<div class="flex flex-col items-center justify-center py-8 text-center">
								<p class="text-muted-foreground mb-4">No notes yet</p>
								<button type="button" tabindex="0" data-slot="button" class={button('outline')} onClick={() => document.querySelector('[data-note-sheet]')?.dispatchEvent(new CustomEvent('opennotesheet', { detail: { contactId, contactName: name } }))}>Add note</button>
							</div>
						}
						<div class="divide-y">
							@for (const note of notes; key note.id) {
								<a class="block active:bg-accent/50 -mx-2 px-2 py-2 rounded-md" href={`/contacts/${contactId}/notes/${note.id}`}>
									<div class="flex items-center space-x-2 w-full">
										<div class="inline-flex h-full items-center text-sm text-muted-foreground">
											{note.who}{' '}
											@if (note.hasStatus) {
												<div class="group relative inline-block mr-2 ml-2">
													<span class="inline-block w-2.5 h-2.5 rounded-full" style={note.statusColor}></span>
													<div class="absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-gray-800 rounded opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none whitespace-nowrap z-10">{note.statusLabel}</div>
												</div>
											}
										</div>
										<div class="flex-1"></div>
										<span class="text-sm text-muted-foreground">{note.date}</span>
									</div>
									<p class="pt-2 text-sm line-clamp-3">{note.text}</p>
								</a>
							}
						</div>
						<InfinitePagination more={false} />
					</div>
				}
				@if (tab === 'tasks') {
					<div data-orientation="horizontal" role="tabpanel" id="contact-tab-panel" aria-labelledby="contact-tab-tasks" tabindex="0" data-slot="tabs-content" class="flex-1 text-sm outline-none mt-4">
						@if (taskCount.startsWith('0 ')) {
							<div class="flex flex-col items-center justify-center py-8 text-center">
									<p class="text-muted-foreground mb-4">No tasks yet</p>
									<button type="button" tabindex="0" data-slot="button" class={button('outline')} onClick={() => document.querySelector('[data-task-sheet]')?.dispatchEvent(new CustomEvent('opentasksheet', { detail: { contactId, contactName: name } }))}>Add task</button>
								</div>
						}
						<TaskRows data={tasks} contactId={contactId} perPage={10} empty="" grouped={true} />
					</div>
				}
				@if (tab === 'details') {
					<div data-orientation="horizontal" role="tabpanel" id="contact-tab-panel" aria-labelledby="contact-tab-details" tabindex="0" data-slot="tabs-content" class="flex-1 text-sm outline-none mt-4">
						<div class="space-y-6">
							<div>
								<h3 class="text-lg font-semibold">Status</h3>
								<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
								<div class="mt-3"><ContactStatusSelect view={view} /></div>
							</div>
							<div>
								<h3 class="text-lg font-semibold">Personal info</h3>
								<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
								<div class="mt-3"><ContactPersonalInfo view={view} /></div>
							</div>
							<div>
								<h3 class="text-lg font-semibold">Background info</h3>
								<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
								<div class="mt-3"><ContactBackgroundInfo view={view} /></div>
							</div>
							<div>
								<h3 class="text-lg font-semibold">Tags</h3>
								<div data-orientation="horizontal" role="none" data-slot="separator" class={separator()}></div>
								<div class="mt-3"><ContactTags view={view} /></div>
							</div>
						</div>
					</div>
				}
			</div>
		</main>
		<ContactEditSheet view={view} sales={sales} meId={meId} />
	</span>
}
