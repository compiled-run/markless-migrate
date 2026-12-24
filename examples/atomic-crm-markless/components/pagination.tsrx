// admin/list-pagination.tsx: rows per page, the range shown, and the page links. It tells the list what was asked
// with `pagechange` and `perpagechange` events on itself (the list navigates to the new address).
import { state } from '@markless/core';
import { closestHome } from '../lib/popups.ts';
import { ChevronDownIcon } from './icons/chevron-down.tsrx';
import { ChevronLeftIcon } from './icons/chevron-left.tsrx';
import { ChevronRightIcon } from './icons/chevron-right.tsrx';
import { placePopup } from '../lib/behaviors.ts';
import { searchNow } from '../lib/list-params.ts';
import { button, select } from '../lib/ui.ts';

export interface PageInfo {
	readonly range: string;
	readonly total: number;
	readonly pages: { key: string; kind: 'page' | 'ellipsis'; n: number; active: boolean }[];
	readonly hasPrev: boolean;
	readonly hasNext: boolean;
	readonly page: number;
	readonly perPage: number;
}

const TRIGGER = "flex items-center justify-between gap-1.5 rounded-md border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-9 data-[size=sm]:h-8 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:bg-input/30 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 h-8 w-fit";
const tell = (event: Event, name: string, value: number) => closestHome(event.target as HTMLElement, '[data-pagination]')?.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: value }));

/** From the page last asked for: pressed twice before the first has come, it goes two pages on. */
const turn = (event: Event, by: number, info: PageInfo) => {
	const page = Number(new URLSearchParams(searchNow()).get('page') ?? 1) + by;
	tell(event, 'pagechange', Math.max(1, Math.min(page, Math.ceil(info.total / info.perPage))));
};

const PER_PAGE = [5, 10, 25, 50];

export function Pagination({ info, options }: { info: PageInfo; options?: number[] }) @{
	let open = state(false);

	<div class="flex items-center justify-end space-x-2 gap-4 undefined" data-pagination="">
		<div class="hidden md:flex items-center space-x-2">
			<p class="text-sm font-medium">Rows per page:</p>
			<button type="button" tabindex="0" id="per-page" role="combobox" aria-expanded={open ? 'true' : 'false'} aria-haspopup="listbox" data-slot="select-trigger" data-size="default" class={TRIGGER} onClick={() => {
				open = !open;
				if (open) placePopup('per-page', 'per-page-pos', 'top', 'center');
			}}>
				<span data-slot="select-value" class="flex flex-1 text-left">{String(info.perPage)}</span>
				<span aria-hidden="true" class="pointer-events-none flex text-muted-foreground"><ChevronDownIcon cls="size-4" /></span>
			</button>
			@if (open) {
				<div data-base-ui-portal="">
					<div role="presentation" style="position: fixed; inset: 0px; user-select: none; z-index: 50;" onClick={() => (open = false)}></div>
					<div data-open="" data-side="top" data-align="center" role="presentation" class="isolate z-50" id="per-page-pos">
						<div data-open="" data-side="top" data-align="center" tabindex="-1" role="presentation" data-slot="select-content" data-align-trigger="false" class={select.content()} onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && (open = false)}>
							<div role="listbox" class="p-1 base-ui-disable-scrollbar">
								@for (const n of options ?? PER_PAGE; key n) {
									<div role="option" tabindex={n === info.perPage ? '0' : '-1'} aria-selected={n === info.perPage ? 'true' : 'false'} data-selected={n === info.perPage ? '' : undefined} data-slot="select-item" class={select.item()} onClick={(event: MouseEvent) => {
										open = false;
										tell(event, 'perpagechange', n);
									}}>
										<div class={select.itemText}>{String(n)}</div>
										<span class={select.itemIndicator} data-selected="" aria-hidden="true" hidden={n !== info.perPage}><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check pointer-events-none" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg></span>
									</div>
								}
							</div>
						</div>
					</div>
				</div>
			}
			<input tabindex="-1" aria-hidden="true" value={String(info.perPage)} style="clip-path: inset(50%); overflow: hidden; white-space: nowrap; border: 0px; padding: 0px; width: 1px; height: 1px; margin: 0px; position: fixed; top: 0px; left: 0px;" />
		</div>
		<div class="text-sm text-muted-foreground">{info.range}</div>
		<nav role="navigation" aria-label="pagination" data-slot="pagination" class="flex justify-center -w-full -mx-auto">
			<ul data-slot="pagination-content" class="flex items-center gap-1">
				<li data-slot="pagination-item">
					@if (!info.hasPrev) {
						<span class="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium size-9">
							<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-left text-muted-foreground" aria-label="Go to previous page"><path d="m15 18-6-6 6-6" /></svg>
						</span>
					}
					<a hidden={!info.hasPrev} data-slot="pagination-link" aria-label="Go to previous page" href="#" class={button('ghost', 'icon')} onClick={(event: MouseEvent) => {
						event.preventDefault();
						turn(event, -1, info);
					}}><ChevronLeftIcon /></a>
				</li>
				@for (const p of info.pages; key p.key) {
					<li data-slot="pagination-item">
						@if (p.kind === 'page') {
							<a aria-current={p.active ? 'page' : undefined} data-slot="pagination-link" data-active={p.active ? 'true' : 'false'} class={button(p.active ? 'outline' : 'ghost', 'icon')} href="#" onClick={(event: MouseEvent) => {
								event.preventDefault();
								tell(event, 'pagechange', p.n);
							}}>{p.kind === 'page' ? String(p.n) : ''}</a>
						}
						@if (p.kind === 'ellipsis') {
							<span aria-hidden="true" data-slot="pagination-ellipsis" class="flex size-9 items-center justify-center [&_svg:not([class*='size-'])]:size-4">
								<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-ellipsis" aria-hidden="true"><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" /></svg>
								<span class="sr-only">More pages</span>
							</span>
						}
					</li>
				}
				<li data-slot="pagination-item">
					<a hidden={!info.hasNext} data-slot="pagination-link" aria-label="Go to next page" href="#" class={button('ghost', 'default', 'gap-1 px-2.5 sm:pr-2.5')} onClick={(event: MouseEvent) => {
						event.preventDefault();
						turn(event, 1, info);
					}}><ChevronRightIcon /></a>
					@if (!info.hasNext) {
						<span class="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium size-9">
							<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-right text-muted-foreground" aria-label="Go to next page"><path d="m9 18 6-6-6-6" /></svg>
						</span>
					}
				</li>
			</ul>
		</nav>
	</div>
}


