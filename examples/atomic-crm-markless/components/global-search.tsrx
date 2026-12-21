// acrm/search/GlobalSearchButton.tsx: the header's search button (the command dialog is written below it).
import { SearchIcon } from './icons.tsrx';
import { button } from '../lib/ui.ts';

export function GlobalSearch() @{
	<button type="button" tabindex="0" data-slot="button" aria-label="Search" aria-keyshortcuts="Control+K Meta+K" class={button('outline', 'default', 'mr-2 w-40 justify-start bg-background px-3 font-normal text-muted-foreground lg:w-64')}>
		<SearchIcon />
		<span class="flex-1 text-left">Search</span>
		<kbd class="pointer-events-none hidden rounded border bg-muted px-1.5 font-sans text-[10px] font-medium lg:inline">⌘K</kbd>
	</button>
}
