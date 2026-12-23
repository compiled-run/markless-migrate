import { computed, state } from '@markless/core';
import { lucide, select } from '@markless/ui';
import type { HeatmapsView, HeatPage, HeatPages, HeatView, Sheet } from '../../server/pages/heatmaps.ts';
import { awaitLook, fitWidth } from '../../lib/heatmap.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { button, choiceOption, popup, selectTrigger } from '../../lib/ui.ts';
import { SearchInput } from '../data-grid.tsrx';
import { Dots } from '../loading.tsrx';
import { ToggleGroup } from '../toggle-group.tsrx';
import { Controls } from './controls.tsrx';
import { FullPanel } from './full-panel.tsrx';

const NOTHING: HeatView = { of: '', width: 0, sheets: [], look: null };
const NO_SHEET: Sheet = { width: 0, height: 0, count: '', summary: '', title: '', dots: [], bands: [] };
const MODES = [{ id: 'click', label: 'Clicks' }, { id: 'scroll', label: 'Scroll' }];
const WIDTHS = [320, 375, 425, 768, 1024, 1440, 1920];

/** A site's pages with where visitors pressed on them, or how far down they came. */
export function Heatmaps({ view, search }: { view: HeatmapsView; search: string }) @{
	let mode = state('click');
	let text = state('');
	const website = computed(() => view.site.id);
	const list = computed(async () => (mode === view.part.mode ? view.part : loadPart('heat-pages', { website, query: search }, { mode })));
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} search={search} />
		<FullPanel height="auto;min-height:900px;min-width:0;overflow:hidden">
			<div class="flex flex-col gap-5 pt-2" style="min-width:0;width:100%">
				<div class="flex flex-col md:flex-row justify-between md:items-center gap-3 md:gap-4" style="min-width:0;width:100%">
					<div class="w-full max-w-md"><SearchInput value={text} placeholder="Search" onInput={(next: string) => (text = next)} /></div>
					<div class="flex flex-row justify-end"><ToggleGroup items={MODES} value={mode} onChange={(next: string) => (mode = next)} /></div>
				</div>
				<div style="position:relative;min-height:900px">
					@try {
						<HeatmapPages list={list} mode={mode} text={text} website={website} search={search} />
					} @pending {
						<Dots />
					} @catch {
						<p role="alert">{t('message.error')}</p>
					}
				</div>
			</div>
		</FullPanel>
	</div>
}

/** The list of pages stands beside the map; on a phone it opens over it. */
function HeatmapPages({ list, mode, text, website, search }: { list: HeatPages; mode: string; text: string; website: string; search: string }) @{
	let clicked = state('');
	let scrolled = state('');
	const pages = computed(() => list.pages.filter((page) => page.path.toLowerCase().includes(text.toLowerCase())));
	const picked = computed(() => (mode === 'scroll' ? scrolled : clicked));
	// The page chosen in this mode; when a search or another range left it out, the first that is there
	const path = computed(() => (!picked || pages.some((page) => page.path === picked) ? (pages.length ? picked : '') : (pages[0]?.path ?? '')));
	const rows = computed(() => pages.map((page) => ({ ...page, on: page.path === path })));
	const visitors = computed(() => pages.find((page) => page.path === path)?.visitors ?? '');
	const none = computed(() => (pages.length === 0 && text ? 'No matching pages' : ''));
	const choose = (next: string) => {
		if (mode === 'scroll') scrolled = next;
		else clicked = next;
	};
	<div style="min-height:inherit">
		<div hidden={list.mode === mode} style="min-height:inherit"><Dots /></div>
		<div class="text-fg-muted text-sm flex justify-center items-center" style="min-height:360px" hidden={list.mode !== mode || list.pages.length > 0}>No data available.</div>
		<div class="heat-layout" hidden={list.mode !== mode || list.pages.length === 0}>
			<div class="heat-side" id="heat-pages" popover="auto" aria-label="Pages"><h2 class="font-semibold tracking-tight text-lg">Pages</h2><PageList pages={rows} none={none} onChoose={choose} /></div>
			<div class="heat-rail" aria-hidden="true"></div>
			<div class="heat-phone flex flex-col gap-2">
				<div class="flex flex-row justify-between items-center gap-[var(--zen-gap)]" style="min-width:0"><span class="text-fg-muted" style="font-size:12px;font-weight:600">Selected page</span><button type="button" class={button('outline')} popovertarget="heat-pages"><span class="flex flex-row items-center gap-2"><lucide.listcheck class="w-4 h-4" />Pages</span></button></div>
				<button type="button" class="heat-chosen flex flex-row justify-between items-center gap-3" hidden={!visitors} popovertarget="heat-pages"><span class="text-sm truncate">{path}</span><span class="heat-count text-sm text-fg-muted">{visitors}</span></button>
			</div>
			<div class="heat-main"><Heatmap path={path} mode={mode} website={website} search={search} /></div>
		</div>
	</div>
}

function PageList({ pages, none, onChoose }: { pages: readonly (HeatPage & { readonly on: boolean })[]; none: string; onChoose: (path: string) => void }) @{
	<div class="heat-list flex flex-col gap-2" onClick={(event: MouseEvent) => {
		const pressed = (event.target as HTMLElement).closest('button');
		if (!pressed) return;
		// On a phone the list lies over the page
		pressed.closest<HTMLElement>(':popover-open')?.hidePopover();
		onChoose(pressed.dataset.path ?? '');
	}}>
		<span class="text-sm text-fg-muted" hidden={!none}>{none}</span>
		@for (const page of pages; key page.path) {
			<button type="button" class="heat-page flex flex-row justify-between items-center gap-2" title={page.path} data-path={page.path} aria-pressed={page.on ? 'true' : 'false'}><span class="text-sm truncate">{page.path}</span><span class="heat-count text-sm text-fg-muted" title={page.title}>{page.visitors}</span></button>
		}
	</div>
}

/** One page, with its marks. Every width visitors had comes in one answer. */
function Heatmap({ path, mode, website, search }: { path: string; mode: string; website: string; search: string }) @{
	let chosen = state('');
	const wanted = computed(() => (path ? `${mode} ${path}` : ''));
	const heat = computed(async () => (path ? loadPart('heatmap', { website, query: search }, { mode, urlPath: path }) : NOTHING));
	const missing = computed(() => `No ${mode} data for this page yet.`);
	<div>
		<div class="flex flex-col justify-center items-center gap-[var(--zen-gap)]" style="min-height:360px" hidden={!!path}><h2 class="font-semibold tracking-tight text-lg">Select a page</h2><span class="text-sm text-fg-muted">Choose a page from the list to view its heatmap.</span></div>
		<div class="flex flex-col gap-[var(--zen-gap)]" hidden={!path}>
			<span class="heat-path text-sm text-fg-muted truncate" data-mode={mode} title={path}>{path}</span>
			@try {
				<div class="flex flex-col gap-[var(--zen-gap)]">
					<div hidden={heat.of === wanted}><HeatWait /></div>
					<div class="flex flex-col gap-[var(--zen-gap)]" hidden={heat.of !== wanted}><HeatSheet heat={heat} chosen={chosen} missing={missing} onWidth={(next: string) => (chosen = next)} /></div>
				</div>
			} @pending {
				<HeatWait />
			} @catch {
				<p role="alert">{t('message.error')}</p>
			}
		</div>
	</div>
}

function HeatWait() @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<div><span class="heat-fact text-sm text-fg-muted">Loading Heatmap...</span></div>
		<div class="heat-canvas" style="height:75vh"><Dots /></div>
	</div>
}

function HeatSheet({ heat, chosen, missing, onWidth }: { heat: HeatView; chosen: string; missing: string; onWidth: (width: string) => void }) @{
	const sheet = computed(() => heat.sheets.find(({ width }) => String(width) === chosen) ?? heat.sheets.find(({ width }) => width === heat.width) ?? NO_SHEET);
	const wide = computed(() => sheet.width);
	const width = computed(() => String(sheet.width));
	const device = computed(() => deviceOf(String(sheet.width)));
	const widths = computed(() => WIDTHS.map((one) => ({ value: String(one), device: deviceOf(String(one)), count: heat.sheets.find((found) => found.width === one)?.count ?? '' })));
	const address = computed(() => heat.look?.url ?? '');
	const looks = computed(() => (heat.look ? [heat.look] : []));
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<div class="flex flex-row flex-wrap justify-between items-center gap-[var(--zen-gap)]">
			<span class="heat-fact heat-summary text-sm text-fg-muted" title={sheet.title || undefined}>{sheet.summary || missing}</span>
			<div class="heat-width flex flex-row items-center gap-2" hidden={!sheet.width}>
				<span class="text-sm text-fg-muted text-nowrap">Screen width:</span>
				<select.root value={width} onChange={(next: string) => onWidth(next)} onOpenChange={() => {}} class="choose">
					<select.trigger role="combobox" class={selectTrigger} style="min-width:132px" aria-label="Screen width"><span class="flex flex-row items-center gap-2 text-nowrap text-sm"><span class="glyph" data-icon={device}></span>{`${width} px`}</span><lucide.chevrondown class="w-4 h-4 text-fg-muted" /></select.trigger>
					<select.content class={popup} aria-label="Screen width">
						<div class="grid gap-1 p-1" style="width:166px">
							@for (const one of widths; key one.value) {
								<select.item value={one.value} class={choiceOption} disabled={!one.count}><select.itemlabel><span class="flex flex-row items-center gap-2 text-nowrap"><span class="glyph" data-icon={one.device}></span>{`${one.value} px`}<span class="text-fg-muted" style="font-variant-numeric:tabular-nums">{one.count}</span></span></select.itemlabel><select.itemindicator class="mark"><lucide.check class="w-4 h-4" /></select.itemindicator></select.item>
							}
						</div>
					</select.content>
				</select.root>
			</div>
		</div>
		<div class="heat-scroll" attach={fitWidth(wide)}>
			<div class="heat-canvas" style={sheet.width ? `--wide:${sheet.width};--high:${sheet.height}` : undefined}>
				<div class="flex justify-center items-center text-sm text-fg-muted" style="min-height:360px" hidden={!!sheet.width}>{missing}</div>
				<div class="heat-surface" hidden={!sheet.width}>
					<div class="heat-look" attach={awaitLook(address)}>
						@for (const look of looks; key look.url) {
							<iframe class="rr-block" style={`height:${look.height}px`} src={look.url} title={look.url} name="umami.disabled" tabindex="-1" loading="lazy" scrolling="no" referrerpolicy="no-referrer"></iframe>
						}
					</div>
					<div class="heat-wait"><Dots /></div>
					<div class="heat-marks">
						@for (const dot of sheet.dots; key dot.key) {
							<div class="heat-dot" style={dot.style} title={dot.title}></div>
						}
						@for (const band of sheet.bands; key band.key) {
							<div class="heat-band" style={band.style} title={band.title}><span>{band.text}</span></div>
						}
					</div>
				</div>
			</div>
		</div>
	</div>
}

/** A phone, a tablet, a laptop or a monitor. */
const deviceOf = (width: string) => (Number(width) < 768 ? 'phone' : Number(width) < 1200 ? 'tablet' : Number(width) < 1600 ? 'laptop' : 'monitor');
