// The titles of drawers and dialogs, drawn only while they are open, as the original mounts them only then: the
// port keeps a closed layer in the page (LOG M1, M20), and a hidden <h2> there would be one more heading on the
// page (the original's mobile specs read the page's only `h2`).
import { drawHtml, esc } from './render.ts';

const sheetTitle = (id: string, spanClass: string) =>
	drawHtml((open: boolean, text: string) => (open ? `<h2 id="${id}" data-slot="drawer-title" class="font-medium text-foreground min-w-0 flex-1 truncate"><span class="${spanClass}">${esc(text)}</span></h2>` : ''));

export const drawContactSheetTitle = sheetTitle('contact-sheet-title', 'text-xl font-semibold');
export const drawNoteSheetTitle = sheetTitle('note-sheet-title', 'text-xl font-semibold truncate');
export const drawTaskSheetTitle = sheetTitle('task-sheet-title', 'text-xl font-semibold truncate');

const SEARCH_DESCRIPTION = 'text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground';
/** The search dialog's screen-reader header (title and description). */
export const drawSearchHeader = drawHtml((open: boolean, _unused: number) =>
	open ? `<h2 id="global-search-title" data-slot="dialog-title" class="leading-none font-medium">Search</h2><p data-slot="dialog-description" class="${SEARCH_DESCRIPTION}">Search contacts, companies, deals, tasks and notes...</p>` : '',
);

/** The "Add filter" sheet's title (misc/ResponsiveFilters.tsx). */
export const drawFilterSheetTitle = drawHtml((open: boolean, _unused: number) =>
	open ? '<h2 id="filter-sheet-title" data-slot="sheet-title" class="font-medium text-foreground text-xl">Add filter</h2>' : '',
);
