// The search dialog's result list (acrm/search/GlobalSearchButton.tsx), drawn as cmdk draws it.
import { avatarHtml } from './contacts-input-render.ts';
import { drawHtml, esc } from './render.ts';
import type { SearchGroup } from './search-view.ts';

const ITEM = "group/command-item relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none in-data-[slot=dialog-content]:rounded-lg! data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-selected:bg-muted data-selected:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-selected:**:[svg]:text-foreground";
/** A row that says more than its name (items-start, a size up). */
const ROW = "group/command-item relative flex cursor-default gap-2 rounded-sm px-2 py-1.5 outline-hidden select-none in-data-[slot=dialog-content]:rounded-lg! data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-selected:bg-muted data-selected:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-selected:**:[svg]:text-foreground";
const GROUP = 'overflow-hidden p-1 text-foreground **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:py-1.5 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:font-medium **:[[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:text-sm';
const MARK = 'rounded-sm bg-yellow-200 text-inherit dark:bg-yellow-400/30';
const svg = (name: string, inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-${name} mt-0.5 shrink-0" aria-hidden="true">${inner}</svg>`;
const ICONS: Record<string, string> = {
	contacts: svg('user', '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle>'),
	companies: svg('building2 lucide-building-2', '<path d="M10 12h4"></path><path d="M10 8h4"></path><path d="M14 21v-3a2 2 0 0 0-4 0v3"></path><path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2"></path><path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16"></path>'),
	deals: svg('dollar-sign', '<line x1="12" x2="12" y1="2" y2="22"></line><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>'),
	tasks: svg('list-todo', '<path d="M13 5h8"></path><path d="M13 12h8"></path><path d="M13 19h8"></path><path d="m3 17 2 2 4-4"></path><rect x="3" y="4" width="6" height="6" rx="1"></rect>'),
	notes: svg('file-text', '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"></path><path d="M14 2v5a1 1 0 0 0 1 1h5"></path><path d="M10 9H8"></path><path d="M16 13H8"></path><path d="M16 17H8"></path>'),
};
const CHEVRON = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down shrink-0" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';

export interface SearchView {
	readonly status: 'hint' | 'recent' | 'loading' | 'results' | 'empty' | 'error';
	readonly groups: SearchGroup[];
}

function html(status: SearchView['status'], groups: SearchGroup[]): string {
	const view: SearchView = { status, groups: groups ?? [] };
	if (view.status === 'hint') return '<div class="px-4 py-6 text-center text-sm text-muted-foreground">Type at least 2 characters to search</div>';
	if (view.status === 'loading') return '<div class="px-4 py-6 text-center text-sm text-muted-foreground">Loading...</div>';
	if (view.status === 'error') return '<div role="alert" class="px-4 py-6 text-center text-sm text-destructive">Search is unavailable right now. Please try again.</div>';
	if (view.status === 'empty') return '<div cmdk-empty="" role="presentation" class="px-4 py-6 text-center text-sm">No result found</div>';
	return view.groups
		.filter((g) => g.count)
		.map((g) => {
			const items = g.items
				.filter((i) => i.shown)
				.map((i) => {
					const mark = (m: string) => (m ? `<mark class="${MARK}">${esc(m)}</mark>` : '');
					const title = `${esc(i.t0)}${mark(i.m0)}${esc(i.t1)}${mark(i.m1)}${esc(i.t2)}${mark(i.m2)}${esc(i.t3)}`;
					if (i.avatar) return `<div cmdk-item="" aria-selected="false" data-selected="false" role="option" data-slot="command-item" data-url="${esc(i.url)}" class="${ROW} items-center text-base">${avatarHtml(i.avatar.src, i.avatar.first, i.avatar.last, '', 'text-[10px]').replace('<span ', '<span style="width: 25px; height: 25px;" ')}<span class="truncate">${title}</span>${i.subtitle ? `<span class="ml-auto shrink-0 text-sm text-muted-foreground">${esc(i.subtitle)}</span>` : ''}</div>`;
					return `<div cmdk-item="" aria-selected="false" data-selected="false" role="option" data-slot="command-item" data-url="${esc(i.url)}" class="${ROW} items-start text-base">${ICONS[g.name] ?? ICONS.notes}<div class="flex min-w-0 flex-1 flex-col gap-0.5"><div class="flex items-baseline gap-2"><span class="${i.titleClass}">${title}</span>${i.subtitle ? `<span class="ml-auto shrink-0 text-sm text-muted-foreground">${esc(i.subtitle)}</span>` : ''}</div>${i.second.length ? `<span class="line-clamp-2 text-sm text-muted-foreground">${i.second.map((part) => (part.isMatch ? mark(part.text) : esc(part.text))).join('')}</span>` : ''}</div></div>`;
				})
				.join('');
			const more = g.more ? `<div cmdk-item="" aria-selected="false" data-selected="false" role="option" data-slot="command-item" data-more="${esc(g.name)}" class="${ITEM} text-sm text-muted-foreground">${CHEVRON}Show more</div>` : '';
			return `<div cmdk-group="" role="presentation" data-slot="command-group" class="${GROUP}"><div cmdk-group-heading="" aria-hidden="true" id="${esc(g.headingId)}">${esc(g.label)}</div><div cmdk-group-items="" role="group" aria-labelledby="${esc(g.headingId)}">${items}${more}</div></div>`;
		})
		.join('');
}

export const drawSearch = drawHtml(html);
