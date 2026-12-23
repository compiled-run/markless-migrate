import { computed, state } from '@markless/core';
import { lucide, modal } from '@markless/ui';
import type { MetricsAnswer } from '../../server/pages/metrics.ts';
import { go } from '../../lib/address.ts';
import { saveCsv } from '../../lib/csv.ts';
import { t } from '../../lib/i18n.ts';
import { loadRows } from '../../lib/rows.ts';
import { button, cell, dialog, headCell } from '../../lib/ui.ts';
import { canFind, viewColumns, viewMenu, viewTitle } from '../../lib/view-menu.ts';
import { Held } from '../dialog.tsrx';
import { fullView } from '../../lib/view.tsrx';
import { SearchInput } from '../data-grid.tsrx';
import { Spinner } from '../loading.tsrx';
import { RowLabel } from './metric-list.tsrx';
import { ViewIcon } from './view-icon.tsrx';

const BOX = `${dialog} full-view`;
const PAGE = 20;
const NONE: MetricsAnswer = { type: '', rows: [], full: [], sheet: [] };
const NAV = 'rounded-[var(--zen-radius)] px-3 py-2 hover:bg-surface-sunken flex flex-row items-center gap-2 text-sm bg-transparent border-0 text-start text-fg cursor-pointer';

/** Every value of one kind with all its numbers, over the page it belongs to (`?view=`). */
export function FullView({ view, websiteId, path, search, without }: { view: string; websiteId: string; path: string; search: string; without: string }) @{
	const full = fullView();
	const type = computed(() => (full.over === view ? full.type : view));
	// Its rows are asked for by the browser, as in the original: a page opened at `?view=` shows it once it is awake
	let awake = state(false);
	const open = computed(() => awake && type !== '');
	const show = (next: string) => {
		full.over = view;
		full.type = next;
		go({ view: next || undefined });
	};
	<div attach={() => {
		awake = true;
	}}>
		<modal.root open={open} onChange={(next: boolean) => next || show('')}>
			<modal.backdrop class="dialog-back">
				<modal.content class={BOX} aria-label={viewTitle(type)}>
					<Held open={open}>
						<FullList type={type} websiteId={websiteId} path={path} search={search} without={without} onShow={show} />
					</Held>
				</modal.content>
			</modal.backdrop>
		</modal.root>
	</div>
}

function FullList({ type, websiteId, path, search, without, onShow }: { type: string; websiteId: string; path: string; search: string; without: string; onShow: (type: string) => void }) @{
	let typed = state({ text: '', of: '' });
	let turned = state({ page: 1, of: '' });
	const find = computed(() => (typed.of === type ? typed.text : ''));
	const page = computed(() => (turned.of === `${type} ${find}` ? turned.page : 1));
	const answer = computed(async ({ signal }) => (type === '' ? NONE : await loadRows({ website: websiteId, type, path, query: search, find: canFind(type) ? find : '', full: '1' }, signal)));
	const rows = computed(() => answer.full.slice((page - 1) * PAGE, page * PAGE));
	const count = computed(() => answer.full.length);
	// Before the first answer the empty one of the closed dialog still stands: that is waiting, not "no data"
	const waiting = computed(() => answer.type === '');
	const pages = computed(() => Math.ceil(count / PAGE));
	const pagesText = computed(() => (pages > 1 ? t('label.page-of', { current: String(page), total: String(pages) }) : ''));
	const recordsText = computed(() => (count ? t('label.number-of-records', { x: count.toLocaleString() }) : ''));
	const menu = computed(() => viewMenu(type, without));
	const columns = computed(() => viewColumns(type));
	const title = computed(() => viewTitle(answer.type));
	const template = computed(() => `--grid-cols:minmax(200px, 2fr) ${columns.map(() => '120px').join(' ')}`);
	const turn = (to: number) => (turned = { page: to, of: `${type} ${find}` });
	<div class="full-grid grid gap-6">
		<nav class="full-menu thin-scroll border-r border-edge pr-3 flex flex-col gap-3" aria-label={t('label.view')}>
			@for (const group of menu; key group.group) {
				<div class="flex flex-col gap-1">
					<div class="px-3 mt-2 flex flex-row"><span class="text-sm font-bold">{group.label}</span></div>
					@for (const item of group.items; key item.id) {
						<button type="button" class={NAV} style={item.on ? 'background:var(--zen-surface-sunken);font-weight:700' : undefined} aria-current={item.on ? 'true' : undefined} onClick={() => onShow(item.id)}><ViewIcon id={item.id} />{item.label}</button>
					}
				</div>
			}
		</nav>
		<div class="flex flex-col" style="min-width:0;min-height:0;overflow:hidden">
			<div class="pb-3 flex flex-row items-center">
				<div class="w-full max-w-md"><SearchInput value={find} onInput={(text: string) => (typed = { text, of: type })} /></div>
				<div class="flex flex-row justify-end gap-[var(--zen-gap)]" style="flex-grow:1">
					<button type="button" class={button('quiet')} data-hint={t('label.download')} aria-label={t('label.download')} onClick={async () => saveCsv(`${type}.csv`, (await loadRows({ website: websiteId, type, path, query: search, find: canFind(type) ? find : '', full: '1' })).sheet)}><lucide.download class="w-4 h-4" /></button>
					<button type="button" class={button('quiet')} aria-label={t('label.close')} onClick={() => onShow('')}><lucide.x class="w-4 h-4" /></button>
				</div>
			</div>
			<div class="full-rows thin-scroll">
				@try {
					<div class="flex flex-col">
						<div role="table" aria-label={title} class="grid w-full relative text-sm full-table" style={template}>
							<div role="row" class="full-row border-b border-edge" hidden={waiting}>
								<div role="columnheader" class={headCell}>{title}</div>
								@for (const column of columns; key column) {
									<div role="columnheader" class={headCell} style="justify-content:flex-end">{column}</div>
								}
							</div>
							@for (const row of rows; key row.key) {
								<div role="row" class="full-row full-line border-b border-edge-muted">
									<div role="cell" class={cell} style="overflow:hidden"><RowLabel text={row.text} href={row.href} icon={row.icon} glyph={row.glyph} look={row.look} external={row.external} /></div>
									@for (const text of row.cells; index i; key i) {
										<div role="cell" class={cell} style="justify-content:flex-end">{text}</div>
									}
								</div>
							}
							<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={count > 0 || waiting}>{t('message.no-data-available')}</div>
						</div>
						<div class="flex flex-row justify-center items-center" style="min-height:300px" hidden={!waiting}><Spinner /></div>
					</div>
				} @pending {
					<div class="flex flex-row justify-center items-center" style="min-height:300px;height:100%"><Spinner /></div>
				} @catch {
					<p role="alert" class="text-sm p-2">{t('message.error')}</p>
				}
			</div>
			@try {
				<div class="pt-3 flex flex-row flex-wrap justify-between items-center gap-3" hidden={!count}>
					<span class="text-sm text-fg-muted">{recordsText}</span>
					<div class="flex flex-row items-center gap-3" hidden={!pagesText}>
						<span class="text-sm text-fg-muted">{pagesText}</span>
						<button type="button" class={button('outline')} aria-label="Previous page" disabled={page <= 1} onClick={() => turn(page - 1)}><lucide.chevronleft class="w-4 h-4" /></button>
						<button type="button" class={button('outline')} aria-label="Next page" disabled={page >= pages} onClick={() => turn(page + 1)}><lucide.chevronright class="w-4 h-4" /></button>
					</div>
				</div>
			} @catch {
				<span></span>
			}
		</div>
	</div>
}
