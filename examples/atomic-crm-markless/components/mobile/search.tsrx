// acrm/search/GlobalSearchButton.tsx on a phone: the header's search icon opens a full-height drawer with the field and
// its Close on one row, searching only what the mobile admin has pages for (no deals), each result opening its phone
// page (lib/search-view.ts). Mounted while open, as the original does.
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { SearchIcon, XIcon } from '../icons.tsrx';
import { focusSoon } from '../../lib/popups.ts';
import { debounce } from '../../lib/debounce.ts';
import { DRAWER_POPUP } from '../../lib/drawer.ts';
import { recentContacts } from '../../lib/recent-contacts.ts';
import { drawSearch } from '../../lib/search-render.ts';
import { askSearch, recentGroup, searchResults, type SearchAnswer, type SearchGroup } from '../../lib/search-view.ts';
import { button } from '../../lib/ui.ts';

const COMMAND = "flex size-full flex-col overflow-hidden rounded-xl! bg-popover p-1 text-popover-foreground [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group]]:px-2 [&_[cmdk-group]:not([hidden])_~[cmdk-group]]:pt-0 [&_[cmdk-input-wrapper]_svg]:h-5 [&_[cmdk-input-wrapper]_svg]:w-5 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-3 [&_[cmdk-item]_svg]:h-5 [&_[cmdk-item]_svg]:w-5 [&_[cmdk-item][data-selected=true]]:bg-transparent! [&_[cmdk-item]:active]:bg-muted!";
const PLACEHOLDER = 'Search contacts, companies, deals, tasks and notes...';
const NOTHING: SearchAnswer = { results: [], q: '' };

function MobileSearchDrawer() @{
	let query = state('');
	let groups = state<SearchGroup[]>([]);
	let status = state<'hint' | 'recent' | 'loading' | 'results' | 'empty' | 'error'>('hint');
	let expanded = state<string[]>([]);
	let answered = state<SearchAnswer>(NOTHING);
	const close = () => document.querySelector('[data-mobile-search]')?.dispatchEvent(new CustomEvent('searchclose'));
	const offerRecent = async () => {
		const contacts = await recentContacts().catch(() => []);
		if (query.trim() || !contacts.length) return;
		groups = [recentGroup(contacts)];
		status = 'recent';
	};
	const run = async (q: string) => {
		if (q.length < 2) {
			status = 'hint';
			groups = [];
			if (!q) void offerRecent();
			return;
		}
		status = 'loading';
		try {
			const answer = await askSearch(q, true);
			if (q !== query.trim()) return;
			answered = answer;
			groups = searchResults(answer.results, q, new Set(expanded), true);
			status = answer.results.length ? 'results' : 'empty';
		} catch {
			status = 'error';
		}
	};
	const type = (event: InputEvent) => {
		query = (event.target as HTMLInputElement).value;
		expanded = [];
		debounce('mobile-search', 300, () => void run(query.trim()));
	};
	const pick = (event: MouseEvent) => {
		const item = (event.target as HTMLElement).closest<HTMLElement>('[cmdk-item]');
		if (item?.dataset.more) {
			expanded = [...expanded, item.dataset.more];
			groups = searchResults(answered.results, answered.q, new Set(expanded), true);
		} else if (item?.dataset.url) {
			const url = item.dataset.url;
			close();
			void navigate(url);
		}
	};

	<div data-base-ui-portal="" data-slot="drawer-portal">
		<div data-open="" role="presentation" data-slot="drawer-overlay" aria-hidden="true" class="fixed inset-0 z-50 min-h-dvh bg-black/10 select-none supports-backdrop-filter:backdrop-blur-xs" style="z-index: 51;" onClick={close}></div>
		<div data-open="" role="presentation" data-slot="drawer-viewport" data-modal="true" class="pointer-events-none fixed inset-0 z-50 select-none data-[modal=true]:pointer-events-auto" style="z-index: 51;">
			<div data-open="" data-swipe-direction="down" role="dialog" tabindex="-1" data-slot="drawer-popup" data-swipe-axis="y" class={DRAWER_POPUP} aria-labelledby="mobile-search-title" aria-describedby="mobile-search-description" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
				<div data-drawer-content="" data-slot="drawer-content" class="flex min-h-0 flex-1 flex-col overflow-hidden overscroll-contain rounded-[inherit] transition-opacity duration-300 ease-[cubic-bezier(0.45,1.005,0,1.005)] select-text">
					<h2 id="mobile-search-title" data-slot="drawer-title" class="font-medium text-foreground sr-only">Search</h2>
					<p id="mobile-search-description" data-slot="drawer-description" class="text-sm text-muted-foreground sr-only">{PLACEHOLDER}</p>
					<div tabindex="-1" data-slot="command" class={COMMAND} cmdk-root="">
						<label cmdk-label="" for="mobile-search-input" id="mobile-search-input-label" style="position: absolute; width: 1px; height: 1px; padding: 0px; margin: -1px; overflow: hidden; clip: rect(0px, 0px, 0px, 0px); white-space: nowrap; border-width: 0px;"></label>
						<div class="flex items-center gap-1 py-2 pl-2 pr-1 *:data-[slot=command-input-wrapper]:flex-1 *:data-[slot=command-input-wrapper]:p-0 **:data-[slot=input-group]:h-11!">
							<div data-slot="command-input-wrapper" class="p-1 pb-0">
								<div data-slot="input-group" role="group" class="group/input-group relative flex h-9 w-full min-w-0 items-center rounded-lg! border border-input/30 bg-input/30 shadow-none! transition-[color,box-shadow] outline-none *:data-[slot=input-group-addon]:pl-2!">
									<input id="mobile-search-input" data-slot="command-input" class="w-full outline-hidden disabled:cursor-not-allowed disabled:opacity-50 text-base flex-1 rounded-none border-0 bg-transparent shadow-none ring-0 focus-visible:ring-0 dark:bg-transparent" placeholder={PLACEHOLDER} cmdk-input="" aria-labelledby="mobile-search-input-label" autocomplete="off" autocorrect="off" spellcheck="false" aria-autocomplete="list" role="combobox" aria-expanded="true" type="text" onInput={type} onFocus={() => {
										if (!query.trim()) void offerRecent();
									}} />
									<div role="group" data-slot="input-group-addon" data-align="inline-start" class="flex h-auto cursor-text items-center justify-center gap-2 py-1.5 text-sm font-medium text-muted-foreground select-none order-first pl-2">
										<SearchIcon cls="size-4 shrink-0 opacity-50" />
									</div>
								</div>
							</div>
							<button type="button" tabindex="0" data-slot="drawer-close" class={button('ghost', 'icon-lg')} onClick={close}>
								<XIcon cls="size-5" />
								<span class="sr-only">Close</span>
							</button>
						</div>
						<div data-slot="command-list" class="no-scrollbar scroll-py-1 overflow-x-hidden overflow-y-auto outline-none overscroll-contain max-h-none min-h-0 flex-1" cmdk-list="" role="listbox" tabindex="-1" aria-label="Suggestions" onTouchStart={() => (document.activeElement as HTMLElement | null)?.blur()}>
							<div cmdk-list-sizer="" attach={drawSearch(status, groups)} onClick={pick}></div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
}

/** The header's icon. */
export function MobileSearchButton() @{
	<button type="button" tabindex="0" data-slot="button" aria-label="Search" class={button('ghost', 'icon', 'rounded-full')} onClick={() => document.querySelector('[data-mobile-search]')?.dispatchEvent(new CustomEvent('opensearch'))}>
		<SearchIcon cls="size-5" />
	</button>
}

/** The drawer's place, outside the header and after the bottom navigation, which would otherwise cover it. */
export function MobileSearch() @{
	let open = state(false);

	<span style="display: contents;" data-mobile-search="" onOpensearch={() => {
		open = true;
		focusSoon('#mobile-search-input');
	}} onSearchclose={() => (open = false)}>
		@if (open) {
			<MobileSearchDrawer />
		}
	</span>
}
