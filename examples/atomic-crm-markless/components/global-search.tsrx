// acrm/search/GlobalSearchButton.tsx: the header's search button (an icon on mobile), Ctrl/Cmd+K, and the dialog that asks
// the server's global_search (300 ms after typing stops, from 2 characters) and shows the results by group, three
// per group until "Show more". Groups and rows are fixed slots filled from each answer (LOG M11).
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { SearchIcon, XIcon } from './icons.tsrx';
import { recentContacts } from '../lib/recent-contacts.ts';
import { searchShortcut } from '../lib/search-shortcut.ts';
import { recentGroup, searchResults, type SearchGroup } from '../lib/search-view.ts';
import { drawSearch } from '../lib/search-render.ts';
import { drawSearchHeader } from '../lib/sheet-title.ts';
import { debounce } from '../lib/debounce.ts';
import { button, dialog } from '../lib/ui.ts';

const DIALOG = 'fixed left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 gap-6 rounded-xl bg-popover text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 overflow-hidden p-0 top-[12vh] translate-y-0 sm:max-w-xl';
const COMMAND = "flex size-full flex-col overflow-hidden rounded-xl! bg-popover p-1 text-popover-foreground [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group]]:px-2 [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5 **:data-[slot=command-input-wrapper]:h-12 [&_[cmdk-input]]:h-12";
// While closed the dialog stays in the page, hidden: it holds no text a page's own text could be confused with (the
// original mounts the dialog only while open).
const PLACEHOLDER = 'Search contacts, companies, deals, tasks and notes...';
const EMPTY: SearchGroup[] = searchResults([], '', new Set());

export function GlobalSearch({ icon }: { icon?: boolean }) @{
	let open = state(false);
	let query = state('');
	let groups = state<SearchGroup[]>(EMPTY);
	let status = state<'hint' | 'recent' | 'loading' | 'results' | 'empty' | 'error'>('hint');
	let expanded = state<string[]>([]);
	let answered = state<{ results: never[]; q: string }>({ results: [], q: '' });
	const offerRecent = async () => {
		const contacts = await recentContacts().catch(() => []);
		if (query.trim() || !contacts.length) return;
		groups = [recentGroup(contacts)];
		status = 'recent';
	};
	const show = () => {
		open = true;
		void offerRecent();
		requestAnimationFrame(() => (document.getElementById('global-search-input') as HTMLInputElement | null)?.focus());
	};
	const close = () => {
		open = false;
		query = '';
		groups = EMPTY;
		status = 'hint';
		expanded = [];
	};
	const run = async (q: string) => {
		if (q.length < 2) {
			status = 'hint';
			groups = EMPTY;
			if (!q) void offerRecent();
			return;
		}
		status = 'loading';
		try {
			const res = await fetch('/api/rpc/global_search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q, resources: ['contacts', 'companies', 'deals', 'tasks', 'contact_notes', 'deal_notes'], max_results: 10 }) });
			if (!res.ok) throw new Error(String(res.status));
			const results = await res.json();
			if (q !== query.trim()) return;
			answered = { results, q };
			groups = searchResults(results, q, new Set(expanded));
			status = results.length ? 'results' : 'empty';
		} catch {
			status = 'error';
		}
	};
	const type = (event: InputEvent) => {
		query = (event.target as HTMLInputElement).value;
		expanded = [];
		debounce('global-search', 300, () => void run(query.trim()));
	};
	const more = (name: string) => {
		expanded = [...expanded, name];
		groups = searchResults(answered.results, answered.q, new Set(expanded));
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[cmdk-item]');
		if (!item) return;
		if (item.dataset.more) more(item.dataset.more);
		else if (item.dataset.url) {
			const url = item.dataset.url;
			close();
			void navigate(url);
		}
	};

	<span style="display: contents;" attach={searchShortcut} onOpensearch={show}>
		@if (icon) {
			<button type="button" tabindex="0" data-slot="button" aria-label="Search" class={button('ghost', 'icon', 'rounded-full')} onClick={show}>
				<SearchIcon cls="size-5" />
			</button>
		} @else {
			<button type="button" tabindex="0" data-slot="button" aria-label="Search" aria-keyshortcuts="Control+K Meta+K" class={button('outline', 'default', 'mr-2 w-40 justify-start bg-background px-3 font-normal text-muted-foreground lg:w-64')} onClick={show}>
				<SearchIcon />
				<span class="flex-1 text-left">Search</span>
				<kbd class="pointer-events-none hidden rounded border bg-muted px-1.5 font-sans text-[10px] font-medium lg:inline">⌘K</kbd>
			</button>
		}
		<div data-base-ui-portal="" data-slot="dialog-portal" hidden={!open}>
			<div role="presentation" data-base-ui-inert="" aria-hidden="true" style="position: fixed; inset: 0px; user-select: none;"></div>
			<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" data-base-ui-inert="" style="user-select: none;" onClick={close}></div>
			<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={DIALOG} aria-labelledby="global-search-title" style="--nested-dialogs: 0;" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
				<div data-slot="dialog-header" class="flex flex-col gap-2 sr-only" attach={drawSearchHeader(open, 0)}></div>
				<div tabindex="-1" data-slot="command" class={COMMAND} cmdk-root="">
					<div data-slot="command-input-wrapper" class="p-1 pb-0">
						<div data-slot="input-group" role="group" class="group/input-group relative flex h-9 w-full min-w-0 items-center rounded-lg! border border-input/30 bg-input/30 shadow-none! transition-[color,box-shadow] outline-none *:data-[slot=input-group-addon]:pl-2!">
							<input id="global-search-input" data-slot="command-input" class="w-full outline-hidden disabled:cursor-not-allowed disabled:opacity-50 text-base pr-8 flex-1 rounded-none border-0 bg-transparent shadow-none ring-0 focus-visible:ring-0 dark:bg-transparent" placeholder={open ? PLACEHOLDER : undefined} cmdk-input="" autocomplete="off" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" value={query} onInput={type} />
							<div role="group" data-slot="input-group-addon" data-align="inline-start" class="flex h-auto cursor-text items-center justify-center gap-2 py-1.5 text-sm font-medium text-muted-foreground select-none order-first pl-2">
								<SearchIcon cls="size-4 shrink-0 opacity-50" />
							</div>
						</div>
					</div>
					<div data-slot="command-list" class="no-scrollbar scroll-py-1 overflow-x-hidden overflow-y-auto outline-none overscroll-contain max-h-[60vh]" cmdk-list="" role="listbox" tabindex="-1" aria-label="Suggestions">
						<div cmdk-list-sizer="" attach={drawSearch(status, groups)} onClick={pick}></div>
					</div>
				</div>
				<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={close}>
					<XIcon />
					<span class="sr-only">Close</span>
				</button>
			</div>
		</div>
	</span>
}
