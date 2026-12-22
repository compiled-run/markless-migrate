// acrm/layout/MobileLayout.tsx: the page (its own MobileHeader and MobileContent), the bottom navigation
// (MobileNavigation.tsx: Dashboard, Contacts, the Create menu, Tasks, Settings) and the notifications. The Create
// menu opens the contact, note and task sheets; on a contact's page the note and task are for that contact.
import { state, type Children } from '@markless/core';
import { ContactSheet } from '../contact-sheet.tsrx';
import { HouseIcon } from '../icons/house.tsrx';
import { ListTodoIcon } from '../icons/list-todo.tsrx';
import { PlusIcon } from '../icons/plus.tsrx';
import { SettingsIcon } from '../icons/settings.tsrx';
import { StickyNoteIcon } from '../icons/sticky-note.tsrx';
import { UserPlusIcon } from '../icons/user-plus.tsrx';
import { UsersIcon } from '../icons/users.tsrx';
import { Toaster } from '../toaster.tsrx';
import { MobileSearch } from './search.tsrx';
import { NoteSheet } from './note-sheet.tsrx';
import { TaskSheet } from './task-sheet.tsrx';
import { layoutRoot } from '../../lib/layout-root.ts';
import { placePopup } from '../../lib/behaviors.ts';
import { configurationAhead } from '../../lib/configuration.ts';
import { button, menu } from '../../lib/ui.ts';
import { pullToRefresh } from '../../lib/pull-to-refresh.ts';

const GUARD = 'clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;';
const NAV_STYLE = 'height: calc(var(--spacing)) * 6;';
const NAV_LINK = 'flex-col gap-1 h-auto py-2 px-1 rounded-md w-16';
const link = (active: boolean) => button('ghost', 'default', active ? NAV_LINK : `${NAV_LINK} text-muted-foreground`);
const ITEM = menu.item('h-12 gap-3 px-4 text-base');

function section(path: string): string | false {
	if (path === '/') return '/';
	for (const s of ['/contacts', '/companies', '/tasks', '/deals', '/settings']) if (path === s || path.startsWith(`${s}/`)) return s;
	return false;
}

export function MobileLayout({ path, meId, sales, contactId, contactName, children }: { path: string; meId: number; sales: { value: string; label: string }[]; contactId: number; contactName: string; children?: Children }) @{
	let createOpen = state(false);
	const current = section(path);
	const openSheet = (selector: string, type: string) => {
		createOpen = false;
		document.querySelector(selector)?.dispatchEvent(new CustomEvent(type, { detail: contactId ? { contactId, contactName } : null }));
	};

	{/* Markless would announce "Updated" each time the page reads its data again (its refresh announcer); the original says nothing. Messages have their own live region. */}
	<div id="root" aria-live="off" attach={layoutRoot}>
		{children}
		<nav aria-label="CRM navigation" attach={pullToRefresh} class="fixed bottom-0 left-0 right-0 z-50 bg-secondary h-14" style={NAV_STYLE}>
			<div class="flex justify-center">
				<a class={link(current === '/')} href="/">
					<HouseIcon cls="size-6" />
					<span class="text-[0.6rem] font-medium">Dashboard</span>
				</a>
				<a class={link(current === '/contacts')} href="/contacts">
					<UsersIcon cls="size-6" />
					<span class="text-[0.6rem] font-medium">Contacts</span>
				</a>
				<button type="button" tabindex="0" data-slot="dropdown-menu-trigger" aria-label="Create" aria-haspopup="menu" aria-expanded={createOpen ? 'true' : 'false'} id="mobile-create" class={button('default', 'icon', 'h-16 w-16 rounded-full -mt-3')} onClick={() => {
					createOpen = !createOpen;
					if (!createOpen) return;
					placePopup('mobile-create', 'mobile-create-pos', 'top', 'center');
					configurationAhead();
				}}>
					<PlusIcon cls="size-10" />
				</button>
				<a class={link(current === '/tasks')} href="/tasks">
					<ListTodoIcon cls="size-6" />
					<span class="text-[0.6rem] font-medium">Tasks</span>
				</a>
				<a class={link(current === '/settings')} href="/settings">
					<SettingsIcon cls="size-6" />
					<span class="text-[0.6rem] font-medium">Settings</span>
				</a>
			</div>
		</nav>
		<Toaster />
		@if (createOpen) {
			<div data-base-ui-portal="">
				<div role="presentation" data-base-ui-inert="" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (createOpen = false)}></div>
				<div data-open="" data-side="top" data-align="center" role="presentation" class="isolate z-50 outline-none" id="mobile-create-pos">
					<span data-type="inside" aria-hidden="true" tabindex="0" style={GUARD}></span>
					<div data-side="top" data-align="center" data-open="" tabindex="-1" role="menu" aria-labelledby="mobile-create" data-slot="dropdown-menu-content" class={menu.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (createOpen = false)}>
						<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={ITEM} onClick={() => openSheet('[data-contact-sheet]', 'opencontactsheet')}>
							<UserPlusIcon cls="size-5" />
							Contact
						</div>
						<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={ITEM} onClick={() => openSheet('[data-note-sheet]', 'opennotesheet')}>
							<StickyNoteIcon cls="size-5" />
							Note
						</div>
						<div role="menuitem" tabindex="-1" data-slot="dropdown-menu-item" data-variant="default" class={ITEM} onClick={() => openSheet('[data-task-sheet]', 'opentasksheet')}>
							<ListTodoIcon cls="size-5" />
							Task
						</div>
					</div>
				</div>
			</div>
		}
		<ContactSheet sales={sales} meId={meId} />
		<MobileSearch />
		<NoteSheet meId={meId} />
		<TaskSheet meId={meId} />
	</div>
}
