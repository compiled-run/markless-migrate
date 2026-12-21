// Titles of layers the port keeps in the page while closed (LOG M1, M20), drawn only while they are open, as the
// original mounts them only then: a hidden <h2> would be one more heading on the page (the original's mobile specs
// read the page's only `h2`). The drawers mount whole while open (components/contact-sheet.tsrx, mobile/*-sheet.tsrx).
import { drawHtml, esc } from './render.ts';

const SEARCH_DESCRIPTION = 'text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground';
/** The search dialog's screen-reader header (title and description). */
export const drawSearchHeader = drawHtml((open: boolean, _unused: number) =>
	open ? `<h2 id="global-search-title" data-slot="dialog-title" class="leading-none font-medium">Search</h2><p data-slot="dialog-description" class="${SEARCH_DESCRIPTION}">Search contacts, companies, deals, tasks and notes...</p>` : '',
);

/** The "Add filter" sheet's title (misc/ResponsiveFilters.tsx). */
export const drawFilterSheetTitle = drawHtml((open: boolean, _unused: number) =>
	open ? '<h2 id="filter-sheet-title" data-slot="sheet-title" class="font-medium text-foreground text-xl">Add filter</h2>' : '',
);
